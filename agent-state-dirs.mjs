// Directories where agent tooling keeps state. They can hold full checkouts of this repo at
// other commits, whose tests and lint errors say nothing about the working tree, so the test
// and lint runs must not walk them. Names only: each config builds its own glob from them.
export const AGENT_STATE_DIRS = ['.claude', '.software-factory', '.autopilot']
