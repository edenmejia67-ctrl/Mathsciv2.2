/* Shared by server (require) and browser (window.NC). No ES modules so both can load it. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NC = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATES = Object.freeze([
    "IDLE", "QR_GENERATED", "WAITING_FOR_CONNECTION", "PLAYER_CONNECTED", "DICE_READY", "DICE_ROLLING",
    "GAME_SELECTED", "GAME_INTRO", "COUNTDOWN", "PLAYING", "GAME_OVER", "RESULT_SAVED", "LEADERBOARD",
    "REWARD_CONFIRMATION", "RESETTING"
  ]);

  // Every legal transition. Anything else is rejected by the server.
  const TRANSITIONS = Object.freeze({
    IDLE: ["QR_GENERATED"],
    QR_GENERATED: ["WAITING_FOR_CONNECTION", "RESETTING"],
    WAITING_FOR_CONNECTION: ["PLAYER_CONNECTED", "RESETTING"],
    PLAYER_CONNECTED: ["DICE_READY", "WAITING_FOR_CONNECTION", "RESETTING"],
    DICE_READY: ["DICE_ROLLING", "WAITING_FOR_CONNECTION", "RESETTING"],
    DICE_ROLLING: ["GAME_SELECTED", "RESETTING"],
    GAME_SELECTED: ["GAME_INTRO", "RESETTING"],
    GAME_INTRO: ["COUNTDOWN", "RESETTING"],
    COUNTDOWN: ["PLAYING", "RESETTING"],
    PLAYING: ["GAME_OVER", "RESETTING"],
    GAME_OVER: ["RESULT_SAVED", "RESETTING"],
    RESULT_SAVED: ["LEADERBOARD", "RESETTING"],
    LEADERBOARD: ["REWARD_CONFIRMATION", "RESETTING"],
    REWARD_CONFIRMATION: ["RESETTING"],
    RESETTING: []
  });

  // Dice face N -> game (matches the README dice mapping).
  const GAMES = Object.freeze([
    { id: "number-catcher", dice: 1, name: "Number Catcher", subtitle: "Multiplication Rush", category: "MATHEMATICS", icon: "✏️",
      duration: 60, controls: "lr", actions: ["left", "right"],
      intro: "A multiplication question stays on screen. Slide the pencil under the card with the RIGHT answer. Wrong card or missed answer costs a heart!" },
    { id: "math-whack", dice: 2, name: "Math Whack", subtitle: "Molecule Mayhem", category: "MATHEMATICS", icon: "🔨",
      duration: 60, controls: "holes", actions: ["hole0", "hole1", "hole2", "hole3", "hole4", "hole5"],
      intro: "Moles pop up wearing numbers. Tap the hole of the mole showing the correct answer. Don't whack the bomb!" },
    { id: "element-shooter", dice: 3, name: "Element Shooter", subtitle: "Cosmic Chemistry", category: "SCIENCE · CHEMISTRY", icon: "🚀",
      duration: 60, controls: "lrs", actions: ["left", "right", "shoot"],
      intro: "Read the chemistry prompt, then shoot the comet that matches. Wrong comet costs a heart. Chain hits for power-ups!" },
    { id: "dino-discovery", dice: 4, name: "Dino Discovery", subtitle: "Nutrient Rush", category: "SCIENCE · BIOLOGY", icon: "🦖",
      duration: 60, controls: "js", actions: ["jump", "slide"],
      intro: "Jump over rocks, slide under branches, dodge junk food and collect nutrients for arcade power-ups!" },
    { id: "dont-press-it", dice: 5, name: "Don't Press It!", subtitle: "Trick Buttons", category: "TRICKY · ATTENTION", icon: "🚫",
      duration: 45, controls: "colors", actions: ["red", "blue", "green", "yellow"],
      intro: "Read the instruction carefully. Some are traps, some change mid-round. Only the NEWEST instruction counts!" },
    { id: "reaction-trap", dice: 6, name: "Reaction Trap", subtitle: "Split-Second", category: "TRICKY · REFLEX", icon: "⚡",
      duration: 0, controls: "tap", actions: ["tap"],
      intro: "Three trials. Wait for the real GO cue, then tap as fast as you can. Tap early and the trial is a false start!" }
  ]);
  const GAME_BY_ID = Object.freeze(Object.fromEntries(GAMES.map(g => [g.id, g])));

  const EV = Object.freeze({
    // host -> server
    HOST_CREATE: "host:create", HOST_REJOIN: "host:rejoin", HOST_DICE_DONE: "host:dice-done", HOST_INTRO_DONE: "host:intro-done",
    HOST_COUNTDOWN_DONE: "host:countdown-done", HOST_RESULT: "host:result", HOST_LEADERBOARD_SEEN: "host:leaderboard-seen",
    HOST_REWARD_CONFIRM: "host:reward-confirm", HOST_RESET: "host:reset", HOST_UI: "host:controller-ui", HOST_PING: "host:ping",
    // controller -> server
    CTRL_JOIN: "controller:join", CTRL_DICE: "controller:dice", CTRL_INPUT: "controller:input", CTRL_PONG: "controller:pong",
    // server -> clients
    STATE: "session:state", CTRL_STATUS: "controller:status", DICE_RESULT: "dice:result", INPUT: "game:input",
    UI: "controller:ui", RESULT: "game:result", BOARD: "board:update", KICK: "session:closed", PING: "net:ping", PONG: "net:pong"
  });

  return { STATES, TRANSITIONS, GAMES, GAME_BY_ID, EV };
});
