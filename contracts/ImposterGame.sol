// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint64, ebool, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ImposterGame
/// @notice 4-player social deduction game. The imposter seat, the secret word, every card and
///         the vote tally are FHE ciphertexts. Stakes earn yield in an ERC-4626 vault; every player
///         gets their principal back and the winning side splits the yield.
contract ImposterGame is ZamaEthereumConfig, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint8 public constant MAX_PLAYERS = 4;
    uint8 public constant WORD_COUNT = 32;
    uint8 public constant IMPOSTER_CARD = 255;
    uint256 public constant MAX_CLUE_BYTES = 24;
    uint64 public constant LOBBY_DURATION = 30 minutes;
    uint64 public constant CLUE_DURATION = 10 minutes;
    uint64 public constant VOTE_DURATION = 5 minutes;

    enum Phase {
        None,
        Lobby,
        Clues,
        Voting,
        Revealing,
        Settled,
        Cancelled
    }

    struct Room {
        Phase phase;
        uint8 joined;
        uint8 clueTurn;
        uint8 votes;
        bool crewWon;
        uint8 revealedImposter;
        uint8 revealedWord;
        uint64 lobbyDeadline;
        uint64 clueDeadline;
        uint64 voteDeadline;
        uint256 stake;
        uint256 shares;
        address[4] players;
        euint8 imposterSeat;
        euint8 wordIndex;
        euint8[4] cards;
        euint8[4] voteCount;
        string[4] clues;
        bool[4] hasVoted;
        uint8[4] revealedVotes;
    }

    /// @notice Public view of a room: everything except ciphertext handles.
    struct RoomView {
        Phase phase;
        uint8 joined;
        uint8 clueTurn;
        uint8 votes;
        bool crewWon;
        uint8 revealedImposter;
        uint8 revealedWord;
        uint64 lobbyDeadline;
        uint64 clueDeadline;
        uint64 voteDeadline;
        uint256 stake;
        uint256 shares;
        address[4] players;
        string[4] clues;
        bool[4] hasVoted;
        uint8[4] revealedVotes;
    }

    IERC20 public immutable token;
    IERC4626 public immutable vault;
    /// @notice ERC-7984 wrapper of `token`. Every player payout is sent as an encrypted transfer of it.
    IERC7984ERC20Wrapper public immutable cToken;
    address public immutable treasury;
    uint256 public nextRoomId = 1;

    mapping(uint256 => Room) private rooms;
    mapping(uint256 => mapping(address => uint8)) private seatPlusOne;

    event RoomCreated(uint256 indexed roomId, address indexed host, uint256 stake);
    event PlayerJoined(uint256 indexed roomId, uint8 seat, address indexed player);
    event Dealt(uint256 indexed roomId);
    event ClueSubmitted(uint256 indexed roomId, uint8 seat, string clue);
    event Voted(uint256 indexed roomId, uint8 seat);
    event RevealRequested(uint256 indexed roomId);
    event Settled(uint256 indexed roomId, uint8 imposterSeat, uint8 wordIndex, bool crewWon, uint256 yieldPerWinner);
    event Cancelled(uint256 indexed roomId);

    error WrongPhase();
    error NotPlayer();
    error AlreadyJoined();
    error NotYourTurn();
    error ClueTooLong();
    error AlreadyVoted();
    error TooEarly();
    error TooLate();
    error BadStake();

    constructor(IERC20 token_, IERC4626 vault_, IERC7984ERC20Wrapper cToken_, address treasury_) {
        token = token_;
        vault = vault_;
        cToken = cToken_;
        treasury = treasury_;
        token_.forceApprove(address(vault_), type(uint256).max);
        token_.forceApprove(address(cToken_), type(uint256).max);
    }

    // ------------------------------------------------------------------ lobby

    /// @notice Opens a room with a fixed stake. The caller does not auto-join.
    /// @param stake Amount of `token` every player deposits.
    /// @return roomId The new room's id.
    function createRoom(uint256 stake) external returns (uint256 roomId) {
        if (stake == 0) revert BadStake();
        roomId = nextRoomId++;
        Room storage r = rooms[roomId];
        r.phase = Phase.Lobby;
        r.stake = stake;
        r.lobbyDeadline = uint64(block.timestamp) + LOBBY_DURATION;
        emit RoomCreated(roomId, msg.sender, stake);
    }

    /// @notice Pulls the stake into the vault and takes the next seat. The 4th join deals the cards.
    /// @dev Caller must approve `stake` to this contract first.
    function joinRoom(uint256 roomId) external nonReentrant {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Lobby) revert WrongPhase();
        if (block.timestamp >= r.lobbyDeadline) revert TooLate();
        if (seatPlusOne[roomId][msg.sender] != 0) revert AlreadyJoined();

        uint8 seat = r.joined++;
        r.players[seat] = msg.sender;
        seatPlusOne[roomId][msg.sender] = seat + 1;

        token.safeTransferFrom(msg.sender, address(this), r.stake);
        r.shares += vault.deposit(r.stake, address(this));
        emit PlayerJoined(roomId, seat, msg.sender);

        if (r.joined == MAX_PLAYERS) _deal(roomId, r);
    }

    /// @dev Draws the imposter seat and word with FHE randomness and builds one card per seat.
    ///      Each card is `select(seat == imposter, IMPOSTER_CARD, word)`, granted only to its player.
    ///      The contract never learns which seat is the imposter.
    function _deal(uint256 roomId, Room storage r) internal {
        r.imposterSeat = FHE.randEuint8(MAX_PLAYERS);
        r.wordIndex = FHE.randEuint8(WORD_COUNT);
        FHE.allowThis(r.imposterSeat);
        FHE.allowThis(r.wordIndex);

        euint8 impCard = FHE.asEuint8(IMPOSTER_CARD);
        for (uint8 i = 0; i < MAX_PLAYERS; i++) {
            ebool isImp = FHE.eq(r.imposterSeat, i);
            euint8 card = FHE.select(isImp, impCard, r.wordIndex);
            FHE.allowThis(card);
            FHE.allow(card, r.players[i]);
            r.cards[i] = card;

            // Encrypted zero with a distinct handle per seat (card & 0), so the 6 reveal handles
            // are always unique even if nobody votes.
            r.voteCount[i] = FHE.and(card, uint8(0));
            FHE.allowThis(r.voteCount[i]);
        }

        r.phase = Phase.Clues;
        r.clueDeadline = uint64(block.timestamp) + CLUE_DURATION;
        emit Dealt(roomId);
    }

    /// @notice Refunds every joined player (principal plus any yield, pro rata) if the room
    ///         did not fill before the lobby deadline.
    function cancelRoom(uint256 roomId) external nonReentrant {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Lobby) revert WrongPhase();
        if (block.timestamp < r.lobbyDeadline) revert TooEarly();

        r.phase = Phase.Cancelled;
        uint256 shares = r.shares;
        r.shares = 0;
        emit Cancelled(roomId);
        if (r.joined == 0) return;

        uint256 assets = vault.redeem(shares, address(this), address(this));
        _splitEvenly(r, assets, r.joined);
    }

    // ------------------------------------------------------------------ clues

    /// @notice Submits the caller's public clue. Seats go in join order.
    function submitClue(uint256 roomId, string calldata clue) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Clues) revert WrongPhase();
        if (bytes(clue).length > MAX_CLUE_BYTES) revert ClueTooLong();
        uint8 seat = _seatOf(roomId);
        if (seat != r.clueTurn) revert NotYourTurn();

        r.clues[seat] = clue;
        emit ClueSubmitted(roomId, seat, clue);
        _advanceClue(r);
    }

    /// @notice After the clue deadline, anyone can record the remaining clues as empty and open voting.
    function skipClue(uint256 roomId) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Clues) revert WrongPhase();
        if (block.timestamp < r.clueDeadline) revert TooEarly();
        while (r.phase == Phase.Clues) {
            emit ClueSubmitted(roomId, r.clueTurn, "");
            _advanceClue(r);
        }
    }

    function _advanceClue(Room storage r) internal {
        if (++r.clueTurn == MAX_PLAYERS) {
            r.phase = Phase.Voting;
            r.voteDeadline = uint64(block.timestamp) + VOTE_DURATION;
        }
    }

    // ------------------------------------------------------------------ voting

    /// @notice Casts an encrypted vote for a seat (0-3). Out-of-range values match no seat: a blank vote.
    /// @dev Every vote runs the same 4-step loop, so gas reveals nothing about the choice.
    function vote(uint256 roomId, externalEuint8 encVote, bytes calldata proof) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Voting) revert WrongPhase();
        if (block.timestamp >= r.voteDeadline) revert TooLate();
        uint8 seat = _seatOf(roomId);
        if (r.hasVoted[seat]) revert AlreadyVoted();
        r.hasVoted[seat] = true;
        r.votes++;

        euint8 v = FHE.fromExternal(encVote, proof);
        for (uint8 j = 0; j < MAX_PLAYERS; j++) {
            euint8 inc = FHE.asEuint8(FHE.eq(v, j));
            r.voteCount[j] = FHE.add(r.voteCount[j], inc);
            FHE.allowThis(r.voteCount[j]);
        }
        emit Voted(roomId, seat);
    }

    // ------------------------------------------------------------------ reveal

    /// @notice Once everyone has voted or the vote deadline passed, makes the imposter seat,
    ///         the word and the 4 vote totals publicly decryptable.
    function requestReveal(uint256 roomId) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Voting) revert WrongPhase();
        if (r.votes < MAX_PLAYERS && block.timestamp < r.voteDeadline) revert TooEarly();

        r.phase = Phase.Revealing;
        FHE.makePubliclyDecryptable(r.imposterSeat);
        FHE.makePubliclyDecryptable(r.wordIndex);
        for (uint8 j = 0; j < MAX_PLAYERS; j++) FHE.makePubliclyDecryptable(r.voteCount[j]);
        emit RevealRequested(roomId);
    }

    /// @notice Handles to send to the relayer's publicDecrypt, in the order finalizeReveal expects:
    ///         [imposterSeat, wordIndex, voteCount0..3].
    function revealHandles(uint256 roomId) public view returns (bytes32[] memory h) {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Revealing && r.phase != Phase.Settled) revert WrongPhase();
        h = new bytes32[](6);
        h[0] = FHE.toBytes32(r.imposterSeat);
        h[1] = FHE.toBytes32(r.wordIndex);
        for (uint8 j = 0; j < MAX_PLAYERS; j++) h[2 + j] = FHE.toBytes32(r.voteCount[j]);
    }

    /// @notice Verifies the KMS decryption proof, picks the winner and settles funds.
    /// @param cleartexts abi.encode(uint8 imposter, uint8 word, uint8 v0, uint8 v1, uint8 v2, uint8 v3),
    ///        exactly as returned by publicDecrypt for `revealHandles(roomId)`.
    /// @param proof The KMS decryption proof from publicDecrypt.
    function finalizeReveal(uint256 roomId, bytes calldata cleartexts, bytes calldata proof) external nonReentrant {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Revealing) revert WrongPhase();
        FHE.checkSignatures(revealHandles(roomId), cleartexts, proof);

        (uint8 imp, uint8 word, uint8 v0, uint8 v1, uint8 v2, uint8 v3) = abi.decode(
            cleartexts,
            (uint8, uint8, uint8, uint8, uint8, uint8)
        );
        uint8[4] memory votes = [v0, v1, v2, v3];
        bool crewWon = computeCrewWon(votes, imp);

        r.phase = Phase.Settled;
        r.revealedImposter = imp;
        r.revealedWord = word;
        r.revealedVotes = votes;
        r.crewWon = crewWon;
        _settle(roomId, r, imp, word, crewWon);
    }

    /// @notice Crew wins only if exactly one seat has the most votes (at least 1) and it is the imposter.
    function computeCrewWon(uint8[4] memory votes, uint8 imposter) public pure returns (bool) {
        uint8 top;
        uint8 topCount;
        bool tie;
        for (uint8 j = 0; j < 4; j++) {
            if (votes[j] > topCount) {
                topCount = votes[j];
                top = j;
                tie = false;
            } else if (votes[j] == topCount && topCount > 0) {
                tie = true;
            }
        }
        return !tie && topCount > 0 && top == imposter;
    }

    function _settle(uint256 roomId, Room storage r, uint8 imp, uint8 word, bool crewWon) internal {
        uint256 shares = r.shares;
        r.shares = 0;
        uint256 assets = vault.redeem(shares, address(this), address(this));
        uint256 principal = r.stake * MAX_PLAYERS;

        if (assets < principal) {
            _splitEvenly(r, assets, MAX_PLAYERS);
            emit Settled(roomId, imp, word, crewWon, 0);
            return;
        }

        uint256 yieldAmt = assets - principal;
        uint256 perWinner = crewWon ? yieldAmt / 3 : yieldAmt;
        uint256 dust = yieldAmt - (crewWon ? perWinner * 3 : perWinner);
        _wrapAll(assets - dust);
        for (uint8 i = 0; i < MAX_PLAYERS; i++) {
            bool winner = crewWon ? i != imp : i == imp;
            _payConfidential(r.players[i], r.stake + (winner ? perWinner : 0));
        }
        if (dust > 0) token.safeTransfer(treasury, dust);
        emit Settled(roomId, imp, word, crewWon, perWinner);
    }

    function _splitEvenly(Room storage r, uint256 assets, uint8 n) internal {
        uint256 each = assets / n;
        _wrapAll(each * n);
        for (uint8 i = 0; i < n; i++) _payConfidential(r.players[i], each);
        uint256 rem = assets - each * n;
        if (rem > 0) token.safeTransfer(treasury, rem);
    }

    /// @dev Wraps the whole pot in one call, so the public ERC-20 transfer shows only the pot,
    ///      never an individual payout.
    function _wrapAll(uint256 amount) internal {
        cToken.wrap(address(this), amount);
    }

    /// @dev Sends `amount` of ctUSD to `to` as an encrypted ERC-7984 transfer. The recipient's
    ///      balance stays an FHE ciphertext that only they can decrypt.
    function _payConfidential(address to, uint256 amount) internal {
        euint64 e = FHE.asEuint64(uint64(amount));
        FHE.allowTransient(e, address(cToken));
        IERC7984(address(cToken)).confidentialTransfer(to, e);
    }

    // ------------------------------------------------------------------ views

    function _seatOf(uint256 roomId) internal view returns (uint8) {
        uint8 s = seatPlusOne[roomId][msg.sender];
        if (s == 0) revert NotPlayer();
        return s - 1;
    }

    /// @notice The caller's encrypted card handle, for user decryption. Only that player is on its ACL.
    function getMyCard(uint256 roomId) external view returns (euint8) {
        Room storage r = rooms[roomId];
        if (r.phase == Phase.None || r.phase == Phase.Lobby || r.phase == Phase.Cancelled) revert WrongPhase();
        return r.cards[_seatOf(roomId)];
    }

    /// @notice Seat of `player` in a room, or -1.
    function seatOf(uint256 roomId, address player) external view returns (int8) {
        return int8(int16(uint16(seatPlusOne[roomId][player])) - 1);
    }

    /// @notice Public room fields for the UI. No ciphertext handles.
    function getRoom(uint256 roomId) external view returns (RoomView memory v) {
        Room storage r = rooms[roomId];
        v.phase = r.phase;
        v.joined = r.joined;
        v.clueTurn = r.clueTurn;
        v.votes = r.votes;
        v.crewWon = r.crewWon;
        v.revealedImposter = r.revealedImposter;
        v.revealedWord = r.revealedWord;
        v.lobbyDeadline = r.lobbyDeadline;
        v.clueDeadline = r.clueDeadline;
        v.voteDeadline = r.voteDeadline;
        v.stake = r.stake;
        v.shares = r.shares;
        v.players = r.players;
        v.clues = r.clues;
        v.hasVoted = r.hasVoted;
        v.revealedVotes = r.revealedVotes;
    }
}
