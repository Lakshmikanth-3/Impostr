// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint64, ebool, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ImposterParty
/// @notice The full party version of the imposter word game, for 4 to 10 players.
///         - 1 imposter for 4-7 players, 2 imposters for 8-10. Who they are, the secret word and every
///           card are FHE ciphertexts drawn with on-chain encrypted randomness; each player can decrypt only their own card.
///         - 2 clue rounds, then a vote. Every vote is encrypted; only the totals are opened, with a KMS proof.
///           The most-voted player is out (a tie removes nobody) and only that player's role is revealed.
///         - The game goes on (1 clue round, then a vote) until every imposter is out (crew wins), or the
///           imposters equal the crew still in, or the vote rounds run out (imposters win).
///         Stakes and payouts are both confidential ERC-7984 transfers: no public token moves during a game.
///         Everyone gets their stake back; the winning side splits a simulated yield paid from this contract's reserve.
/// @dev A confidential transfer moves 0 instead of reverting when the sender's balance is too low, and the contract
///      cannot see that. So it keeps an encrypted "paid" flag per seat and multiplies it into the payout: a seat that
///      did not pay gets nothing back, and nobody (not even this contract) learns which seat that was.
contract ImposterParty is ZamaEthereumConfig, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint8 public constant MIN_PLAYERS = 4;
    uint8 public constant MAX_PLAYERS = 10;
    uint8 public constant MAX_CLUE_ROUNDS = 5; // 2 + (most vote rounds, 4) - 1
    uint8 public constant WORD_COUNT = 32;
    uint8 public constant IMPOSTER_CARD = 255;
    uint8 public constant NONE = 255;
    uint256 public constant MAX_CLUE_BYTES = 24;
    uint64 public constant LOBBY_DURATION = 30 minutes;
    uint64 public constant CLUE_DURATION = 10 minutes;
    uint64 public constant VOTE_DURATION = 5 minutes;
    /// @notice Bounds how much reserve one game can earn.
    uint64 public constant MAX_STAKE = 1_000e6;
    /// @notice A game stops earning after this long, so an abandoned one cannot drain the reserve.
    uint64 public constant ACCRUAL_WINDOW = 20 minutes;

    enum Phase {
        None,
        Lobby,
        Clues,
        Voting,
        Tallying, // vote totals are being decrypted
        RoleReveal, // the eliminated player's role is being decrypted
        FinalReveal, // game over: imposters and word are being decrypted for payouts
        Settled,
        Cancelled
    }

    struct Room {
        Phase phase;
        address host;
        uint8 maxPlayers;
        uint8 joined;
        uint8 numImposters;
        uint8 aliveCount;
        uint8 impostersCaught;
        uint8 clueRound; // index of the current clue round
        uint8 cluesBeforeVote; // clue rounds left before the next vote
        uint8 clueTurn; // seat whose clue is next
        uint8 voteRound; // vote rounds completed
        uint8 maxVoteRounds;
        uint8 votes;
        uint8 lastEliminated;
        bool lastWasImposter;
        bool crewWon;
        uint8 revealedImp1;
        uint8 revealedImp2;
        uint8 revealedWord;
        uint64 lobbyDeadline;
        uint64 phaseDeadline;
        uint64 dealtAt; // the simulated yield runs from here
        uint64 stake;
        address[10] players;
        bool[10] eliminated;
        bool[10] hasVoted;
        uint8[10] lastTally;
        ebool[10] paid; // whether the seat's stake really arrived
        euint8 imp1;
        euint8 imp2;
        euint8 wordIndex;
        euint8[10] cards;
        ebool[10] isImposter;
        /// @dev All vote totals of the current round in one ciphertext: 4 bits per seat (seat j at bits 4j..4j+3).
        ///      At most 10 votes per round, so a counter never passes 15.
        euint64 tally;
    }

    /// @notice Public view of a room: everything except ciphertext handles.
    struct RoomView {
        Phase phase;
        address host;
        uint8 maxPlayers;
        uint8 joined;
        uint8 numImposters;
        uint8 aliveCount;
        uint8 impostersCaught;
        uint8 clueRound;
        uint8 cluesBeforeVote;
        uint8 clueTurn;
        uint8 voteRound;
        uint8 maxVoteRounds;
        uint8 votes;
        uint8 lastEliminated;
        bool lastWasImposter;
        bool crewWon;
        uint8 revealedImp1;
        uint8 revealedImp2;
        uint8 revealedWord;
        uint64 lobbyDeadline;
        uint64 phaseDeadline;
        uint64 stake;
        address[10] players;
        bool[10] eliminated;
        bool[10] hasVoted;
        uint8[10] lastTally;
    }

    /// @notice The ERC-7984 token every stake and payout is made in.
    IERC7984ERC20Wrapper public immutable cToken;
    /// @notice Simulated yield per second, as a fraction of the stakes scaled by 1e18.
    uint256 public immutable ratePerSecondWad;
    /// @notice cToken set aside to pay yield. Public, and separate from the stakes.
    uint64 public yieldReserve;
    uint256 public nextRoomId = 1;

    mapping(uint256 => Room) private rooms;
    mapping(uint256 => mapping(address => uint8)) private seatPlusOne;
    mapping(uint256 => string[10][5]) private clueBook;

    event RoomCreated(uint256 indexed roomId, address indexed host, uint64 stake, uint8 maxPlayers);
    event PlayerJoined(uint256 indexed roomId, uint8 seat, address indexed player);
    event Dealt(uint256 indexed roomId, uint8 players, uint8 imposters);
    event ClueSubmitted(uint256 indexed roomId, uint8 round, uint8 seat, string clue);
    event Voted(uint256 indexed roomId, uint8 seat);
    event TallyRequested(uint256 indexed roomId, uint8 voteRound);
    event VoteResult(uint256 indexed roomId, uint8 voteRound, uint8 eliminated);
    event Eliminated(uint256 indexed roomId, uint8 seat, bool wasImposter);
    event GameOver(uint256 indexed roomId, bool crewWon);
    event Settled(uint256 indexed roomId, uint8 imposter1, uint8 imposter2, uint8 wordIndex, bool crewWon, uint64 yieldPerWinner);
    event Cancelled(uint256 indexed roomId);
    event ReserveFunded(address indexed from, uint64 amount);

    error WrongPhase();
    error NotPlayer();
    error AlreadyJoined();
    error NotYourTurn();
    error ClueTooLong();
    error AlreadyVoted();
    error Eliminated_();
    error TooEarly();
    error TooLate();
    error BadStake();
    error BadToken();
    error BadSize();
    error NotEnoughPlayers();

    constructor(IERC7984ERC20Wrapper cToken_, uint256 ratePerSecondWad_) {
        if (cToken_.rate() != 1) revert BadToken(); // the accounting below assumes 1 cToken unit = 1 token unit
        cToken = cToken_;
        ratePerSecondWad = ratePerSecondWad_;
    }

    /// @notice Adds to the yield reserve: pulls the underlying token from the caller and wraps it into cToken.
    function fundReserve(uint64 amount) external nonReentrant {
        IERC20 token = IERC20(cToken.underlying());
        yieldReserve += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        token.forceApprove(address(cToken), amount);
        cToken.wrap(address(this), amount);
        emit ReserveFunded(msg.sender, amount);
    }

    // ------------------------------------------------------------------ rules

    /// @notice Imposters for a table of `n`: 1 for 4-7 players, 2 for 8-10.
    function impostersFor(uint8 n) public pure returns (uint8) {
        return n >= 8 ? 2 : 1;
    }

    /// @notice Most vote rounds for a table of `n`: 1 (4), 2 (5-6), 3 (7-8), 4 (9-10).
    function voteRoundsFor(uint8 n) public pure returns (uint8) {
        return (n - 1) / 2;
    }

    // ------------------------------------------------------------------ lobby

    /// @notice Opens a room for up to `maxPlayers` (4-10). The caller does not auto-join.
    function createRoom(uint64 stake, uint8 maxPlayers) external returns (uint256 roomId) {
        if (stake == 0 || stake > MAX_STAKE) revert BadStake();
        if (maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) revert BadSize();
        roomId = nextRoomId++;
        Room storage r = rooms[roomId];
        r.phase = Phase.Lobby;
        r.host = msg.sender;
        r.maxPlayers = maxPlayers;
        r.stake = stake;
        r.lobbyDeadline = uint64(block.timestamp) + LOBBY_DURATION;
        emit RoomCreated(roomId, msg.sender, stake, maxPlayers);
    }

    /// @notice Takes the next seat and pulls the stake as a confidential transfer. A full room starts automatically.
    ///         The caller must first make this contract an operator: `cToken.setOperator(game, until)`.
    function joinRoom(uint256 roomId) external nonReentrant {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Lobby) revert WrongPhase();
        if (block.timestamp >= r.lobbyDeadline) revert TooLate();
        if (seatPlusOne[roomId][msg.sender] != 0) revert AlreadyJoined();

        uint8 seat = r.joined++;
        r.players[seat] = msg.sender;
        seatPlusOne[roomId][msg.sender] = seat + 1;

        euint64 amount = FHE.asEuint64(r.stake);
        FHE.allowTransient(amount, address(cToken));
        ebool paid = FHE.eq(cToken.confidentialTransferFrom(msg.sender, address(this), amount), amount);
        FHE.allowThis(paid);
        r.paid[seat] = paid;
        emit PlayerJoined(roomId, seat, msg.sender);

        if (r.joined == r.maxPlayers) _deal(roomId, r);
    }

    /// @notice Starts with the players seated so far (at least 4). The host can start any time;
    ///         after the lobby deadline anyone can.
    function startGame(uint256 roomId) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Lobby) revert WrongPhase();
        if (r.joined < MIN_PLAYERS) revert NotEnoughPlayers();
        if (msg.sender != r.host && block.timestamp < r.lobbyDeadline) revert TooEarly();
        _deal(roomId, r);
    }

    /// @dev Draws the imposters and the word with FHE randomness and builds one card per seat:
    ///      `select(seat is an imposter, IMPOSTER_CARD, word)`, granted only to its player.
    ///      Seat = 16-bit random mod n (bias below 0.02%); a second imposter is offset by 1..n-1, so it never
    ///      lands on the first. The contract never learns who the imposters are.
    function _deal(uint256 roomId, Room storage r) internal {
        uint8 n = r.joined;
        r.numImposters = impostersFor(n);
        r.maxVoteRounds = voteRoundsFor(n);
        r.aliveCount = n;
        r.dealtAt = uint64(block.timestamp);
        r.lastEliminated = NONE;
        r.revealedImp2 = NONE;

        r.imp1 = FHE.asEuint8(FHE.rem(FHE.randEuint16(), uint16(n)));
        FHE.allowThis(r.imp1);
        if (r.numImposters == 2) {
            euint8 offset = FHE.add(FHE.asEuint8(FHE.rem(FHE.randEuint16(), uint16(n - 1))), uint8(1));
            r.imp2 = FHE.rem(FHE.add(r.imp1, offset), n);
            FHE.allowThis(r.imp2);
        }
        r.wordIndex = FHE.randEuint8(WORD_COUNT);
        FHE.allowThis(r.wordIndex);

        euint8 impCard = FHE.asEuint8(IMPOSTER_CARD);
        for (uint8 i = 0; i < n; i++) {
            ebool isImp = FHE.eq(r.imp1, i);
            if (r.numImposters == 2) isImp = FHE.or(isImp, FHE.eq(r.imp2, i));
            FHE.allowThis(isImp);
            r.isImposter[i] = isImp;

            euint8 card = FHE.select(isImp, impCard, r.wordIndex);
            FHE.allowThis(card);
            FHE.allow(card, r.players[i]);
            r.cards[i] = card;
        }
        _resetVotes(r);
        r.cluesBeforeVote = 2;
        _openClueRound(r);
        emit Dealt(roomId, n, r.numImposters);
    }

    /// @notice If fewer than 4 joined by the lobby deadline, refunds every stake that was paid.
    function cancelRoom(uint256 roomId) external nonReentrant {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Lobby) revert WrongPhase();
        if (block.timestamp < r.lobbyDeadline) revert TooEarly();
        if (r.joined >= MIN_PLAYERS) revert TooLate(); // enough players: start the game instead

        r.phase = Phase.Cancelled;
        emit Cancelled(roomId);
        for (uint8 i = 0; i < r.joined; i++) _pay(r, i, r.stake);
    }

    // ------------------------------------------------------------------ clues

    function _openClueRound(Room storage r) internal {
        r.phase = Phase.Clues;
        r.clueTurn = _nextAlive(r, 0);
        r.phaseDeadline = uint64(block.timestamp) + CLUE_DURATION;
    }

    /// @notice Submits the caller's public one-word clue. Players still in go in seat order.
    function submitClue(uint256 roomId, string calldata clue) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Clues) revert WrongPhase();
        if (bytes(clue).length > MAX_CLUE_BYTES) revert ClueTooLong();
        uint8 seat = _seatOf(roomId);
        if (seat != r.clueTurn) revert NotYourTurn();
        clueBook[roomId][r.clueRound][seat] = clue;
        emit ClueSubmitted(roomId, r.clueRound, seat, clue);
        _advanceClue(r);
    }

    /// @notice After the clue deadline, anyone can record the missing clues of this round as empty.
    function skipClue(uint256 roomId) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Clues) revert WrongPhase();
        if (block.timestamp < r.phaseDeadline) revert TooEarly();
        uint8 round = r.clueRound;
        while (r.phase == Phase.Clues && r.clueRound == round) {
            emit ClueSubmitted(roomId, round, r.clueTurn, "");
            _advanceClue(r);
        }
    }

    function _advanceClue(Room storage r) internal {
        uint8 next = _nextAlive(r, r.clueTurn + 1);
        if (next != NONE) {
            r.clueTurn = next;
            return;
        }
        r.clueRound++;
        if (--r.cluesBeforeVote > 0) {
            _openClueRound(r);
            return;
        }
        r.phase = Phase.Voting;
        r.votes = 0;
        for (uint8 i = 0; i < r.joined; i++) r.hasVoted[i] = false;
        r.phaseDeadline = uint64(block.timestamp) + VOTE_DURATION;
    }

    function _nextAlive(Room storage r, uint8 from) internal view returns (uint8) {
        for (uint8 i = from; i < r.joined; i++) if (!r.eliminated[i]) return i;
        return NONE;
    }

    // ------------------------------------------------------------------ voting

    /// @notice Casts an encrypted vote for a seat. Votes for an empty seat, out-of-range values, or a player
    ///         already out count for nobody. Every vote runs the same operations, so gas reveals nothing.
    /// @dev Adds `1 << (4 * seat)` to the packed tally: a handful of FHE operations per vote instead of 3 per seat.
    function vote(uint256 roomId, externalEuint8 encVote, bytes calldata proof) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Voting) revert WrongPhase();
        if (block.timestamp >= r.phaseDeadline) revert TooLate();
        uint8 seat = _seatOf(roomId);
        if (r.eliminated[seat]) revert Eliminated_();
        if (r.hasVoted[seat]) revert AlreadyVoted();
        r.hasVoted[seat] = true;
        r.votes++;

        euint8 v = FHE.fromExternal(encVote, proof);
        euint64 inc = FHE.select(FHE.lt(v, r.joined), FHE.shl(FHE.asEuint64(1), FHE.mul(v, uint8(4))), FHE.asEuint64(0));
        r.tally = FHE.add(r.tally, inc);
        FHE.allowThis(r.tally);
        emit Voted(roomId, seat);
    }

    function _resetVotes(Room storage r) internal {
        r.tally = FHE.asEuint64(0);
        FHE.allowThis(r.tally);
    }

    /// @notice Once everyone still in has voted, or the vote deadline passed, opens the vote totals for decryption.
    function requestTally(uint256 roomId) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Voting) revert WrongPhase();
        if (r.votes < r.aliveCount && block.timestamp < r.phaseDeadline) revert TooEarly();
        r.phase = Phase.Tallying;
        FHE.makePubliclyDecryptable(r.tally);
        emit TallyRequested(roomId, r.voteRound);
    }

    /// @notice Handle for publicDecrypt in the Tallying phase: the packed vote totals (4 bits per seat).
    function tallyHandles(uint256 roomId) public view returns (bytes32[] memory h) {
        h = new bytes32[](1);
        h[0] = FHE.toBytes32(rooms[roomId].tally);
    }

    /// @notice Verifies the KMS proof for the vote totals and removes the single most-voted player still in.
    /// @param cleartexts abi.encode(uint64 packedTotals), as publicDecrypt returns it for `tallyHandles`.
    function finalizeTally(uint256 roomId, bytes calldata cleartexts, bytes calldata proof) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.Tallying) revert WrongPhase();
        FHE.checkSignatures(tallyHandles(roomId), cleartexts, proof);

        uint64 packed = abi.decode(cleartexts, (uint64));
        uint8 top = NONE;
        uint8 topCount;
        bool tie;
        for (uint8 j = 0; j < r.joined; j++) {
            uint8 c = uint8((packed >> (4 * uint64(j))) & 15);
            r.lastTally[j] = c;
            if (r.eliminated[j]) continue;
            if (c > topCount) {
                topCount = c;
                top = j;
                tie = false;
            } else if (c == topCount && c > 0) {
                tie = true;
            }
        }
        r.voteRound++;
        uint8 out = (tie || topCount == 0) ? NONE : top;
        r.lastEliminated = out;
        emit VoteResult(roomId, r.voteRound, out);
        _resetVotes(r);

        if (out == NONE) {
            _afterVote(roomId, r);
            return;
        }
        r.eliminated[out] = true;
        r.aliveCount--;
        r.phase = Phase.RoleReveal;
        FHE.makePubliclyDecryptable(r.isImposter[out]);
    }

    /// @notice Handle for publicDecrypt in the RoleReveal phase: whether the eliminated player was an imposter.
    function roleHandle(uint256 roomId) public view returns (bytes32[] memory h) {
        Room storage r = rooms[roomId];
        h = new bytes32[](1);
        h[0] = FHE.toBytes32(r.isImposter[r.lastEliminated]);
    }

    /// @notice Verifies the KMS proof for the eliminated player's role, then continues or ends the game.
    function finalizeRole(uint256 roomId, bytes calldata cleartexts, bytes calldata proof) external {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.RoleReveal) revert WrongPhase();
        FHE.checkSignatures(roleHandle(roomId), cleartexts, proof);
        bool wasImp = abi.decode(cleartexts, (bool));
        r.lastWasImposter = wasImp;
        if (wasImp) r.impostersCaught++;
        emit Eliminated(roomId, r.lastEliminated, wasImp);
        _afterVote(roomId, r);
    }

    function _afterVote(uint256 roomId, Room storage r) internal {
        uint8 impLeft = r.numImposters - r.impostersCaught;
        uint8 crewLeft = r.aliveCount - impLeft;
        if (impLeft == 0) return _gameOver(roomId, r, true);
        if (impLeft >= crewLeft || r.voteRound >= r.maxVoteRounds) return _gameOver(roomId, r, false);
        r.cluesBeforeVote = 1;
        _openClueRound(r);
    }

    function _gameOver(uint256 roomId, Room storage r, bool crewWon) internal {
        r.crewWon = crewWon;
        r.phase = Phase.FinalReveal;
        FHE.makePubliclyDecryptable(r.imp1);
        if (r.numImposters == 2) FHE.makePubliclyDecryptable(r.imp2);
        FHE.makePubliclyDecryptable(r.wordIndex);
        emit GameOver(roomId, crewWon);
    }

    // ------------------------------------------------------------------ settlement

    /// @notice Handles for publicDecrypt in the FinalReveal phase: [imposter1, (imposter2), word].
    function finalHandles(uint256 roomId) public view returns (bytes32[] memory h) {
        Room storage r = rooms[roomId];
        h = new bytes32[](r.numImposters + 1);
        h[0] = FHE.toBytes32(r.imp1);
        if (r.numImposters == 2) h[1] = FHE.toBytes32(r.imp2);
        h[r.numImposters] = FHE.toBytes32(r.wordIndex);
    }

    /// @notice Verifies the KMS proof for who the imposters were and the word, then pays everyone.
    function finalizeGame(uint256 roomId, bytes calldata cleartexts, bytes calldata proof) external nonReentrant {
        Room storage r = rooms[roomId];
        if (r.phase != Phase.FinalReveal) revert WrongPhase();
        FHE.checkSignatures(finalHandles(roomId), cleartexts, proof);
        uint8 imp1 = uint8(uint256(bytes32(cleartexts[0:32])));
        uint8 imp2 = r.numImposters == 2 ? uint8(uint256(bytes32(cleartexts[32:64]))) : NONE;
        uint8 word = uint8(uint256(bytes32(cleartexts[32 * uint256(r.numImposters):32 * uint256(r.numImposters) + 32])));

        r.phase = Phase.Settled;
        r.revealedImp1 = imp1;
        r.revealedImp2 = imp2;
        r.revealedWord = word;

        uint8 winners = r.crewWon ? r.joined - r.numImposters : r.numImposters;
        uint64 perWinner = yieldSoFar(roomId) / winners;
        yieldReserve -= perWinner * winners;
        for (uint8 i = 0; i < r.joined; i++) {
            bool imp = i == imp1 || i == imp2;
            _pay(r, i, r.stake + (imp != r.crewWon ? perWinner : 0));
        }
        emit Settled(roomId, imp1, imp2, word, r.crewWon, perWinner);
    }

    /// @notice Simulated yield a dealt game has earned: the stakes at a fixed testnet rate, never more than the reserve.
    function yieldSoFar(uint256 roomId) public view returns (uint64) {
        Room storage r = rooms[roomId];
        if (r.dealtAt == 0) return 0;
        uint256 time = block.timestamp - r.dealtAt;
        if (time > ACCRUAL_WINDOW) time = ACCRUAL_WINDOW;
        uint256 owed = (uint256(r.stake) * r.joined * ratePerSecondWad * time) / 1e18;
        return owed < yieldReserve ? uint64(owed) : yieldReserve;
    }

    /// @dev Encrypted ERC-7984 transfer of `amount` if the seat really paid its stake, else of 0.
    function _pay(Room storage r, uint8 seat, uint64 amount) internal {
        euint64 e = FHE.select(r.paid[seat], FHE.asEuint64(amount), FHE.asEuint64(0));
        FHE.allowTransient(e, address(cToken));
        cToken.confidentialTransfer(r.players[seat], e);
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

    /// @notice Every clue so far: clues[round][seat]. Empty strings are missing or skipped clues.
    function getClues(uint256 roomId) external view returns (string[10][5] memory) {
        return clueBook[roomId];
    }

    /// @notice Public room fields for the UI. No ciphertext handles.
    function getRoom(uint256 roomId) external view returns (RoomView memory v) {
        Room storage r = rooms[roomId];
        v.phase = r.phase;
        v.host = r.host;
        v.maxPlayers = r.maxPlayers;
        v.joined = r.joined;
        v.numImposters = r.numImposters;
        v.aliveCount = r.aliveCount;
        v.impostersCaught = r.impostersCaught;
        v.clueRound = r.clueRound;
        v.cluesBeforeVote = r.cluesBeforeVote;
        v.clueTurn = r.clueTurn;
        v.voteRound = r.voteRound;
        v.maxVoteRounds = r.maxVoteRounds;
        v.votes = r.votes;
        v.lastEliminated = r.lastEliminated;
        v.lastWasImposter = r.lastWasImposter;
        v.crewWon = r.crewWon;
        v.revealedImp1 = r.revealedImp1;
        v.revealedImp2 = r.revealedImp2;
        v.revealedWord = r.revealedWord;
        v.lobbyDeadline = r.lobbyDeadline;
        v.phaseDeadline = r.phaseDeadline;
        v.stake = r.stake;
        v.players = r.players;
        v.eliminated = r.eliminated;
        v.hasVoted = r.hasVoted;
        v.lastTally = r.lastTally;
    }
}
