/**
 * The architecture diagram's one lazy import.
 *
 * React Flow is a sizeable chunk, loaded only when the diagram opens. Each
 * `import()` site gets its own chunk from the bundler, so every place that
 * loads the diagram goes through this function: the architecture view (A),
 * the tour's proofs, and booth offline mode, which calls it at boot so the
 * offline cache holds that exact chunk before anyone presses A with no network.
 */
export const loadFlowDiagram = () => import("./flow-diagram");
