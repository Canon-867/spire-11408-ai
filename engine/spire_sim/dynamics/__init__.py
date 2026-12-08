"""WS-2: FSRS forgetting dynamics, 2500h/SAN model, and 5000x Monte Carlo 985 win-rate engine."""

from spire_sim.dynamics.fsrs import (
    AgentConfig,
    NodeState,
    SimulationResult,
    STRATEGY_CONFIGS,
    StrategyPreset,
    WeekTelemetry,
    advance_one_week_decay,
    apply_study_hours,
    compute_retrievability,
    san_efficiency_multiplier,
    simulate_40_weeks,
)
from spire_sim.dynamics.monte_carlo import (
    MonteCarloResult,
    REFERENCE_SCHOOLS,
    SchoolCutoffSpec,
    run_monte_carlo,
)

__all__ = [
    "AgentConfig",
    "MonteCarloResult",
    "NodeState",
    "REFERENCE_SCHOOLS",
    "SchoolCutoffSpec",
    "SimulationResult",
    "STRATEGY_CONFIGS",
    "StrategyPreset",
    "WeekTelemetry",
    "advance_one_week_decay",
    "apply_study_hours",
    "compute_retrievability",
    "run_monte_carlo",
    "san_efficiency_multiplier",
    "simulate_40_weeks",
]
