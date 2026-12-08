"""Unit and integration tests for WS-2: 985 school library and BayesianCalibrator."""

from __future__ import annotations

import json
import math
from itertools import pairwise
from pathlib import Path

import pytest
from spire_sim.dynamics import (
    DEFAULT_OBS_STDS,
    DEFAULT_PRIOR_STDS,
    DEFAULT_SCHOOLS_PATH,
    BayesianCalibrator,
    NodeState,
    SchoolCutoffSpec,
    SchoolValidationError,
    get_school,
    get_school_spec,
    list_school_ids,
    load_schools,
    run_monte_carlo,
    to_cutoff_spec,
)
from spire_sim.knowledge import load_knowledge_base
from spire_sim.schemas import SchoolCutoff, Subject

DATA_CARDS_DIR = Path(__file__).resolve().parents[2] / "data" / "cards"

EXPECTED_SCHOOL_ORDER = [
    "sjtu_cs_11408",
    "zju_cs_11408",
    "fdu_cs_11408",
    "nju_cs_11408",
    "ustc_cs_11408",
    "buaa_cs_11408",
    "hust_cs_11408",
    "whu_cs_11408",
    "csu_cs_11408",
    "scu_cs_11408",
]


@pytest.fixture(scope="module")
def kb():
    return load_knowledge_base(DATA_CARDS_DIR)


def _make_uniform_states(kb, *, mastery_level: float = 0.78) -> dict[str, NodeState]:
    """Build synthetic unlocked NodeState dict at a chosen mastery level."""
    return {
        n.node_id: NodeState(
            node_id=n.node_id,
            unlocked=True,
            stability_days=45.0,
            retrievability=mastery_level,
            depth=mastery_level,
            proficiency=mastery_level,
        )
        for n in kb.nodes
    }


# --- 1. 985 School Cutoff Library Tests ---


def test_load_schools_schema_and_ten_school_gradient() -> None:
    schools = load_schools(DEFAULT_SCHOOLS_PATH)
    assert len(schools) == 10
    assert all(isinstance(s, SchoolCutoff) for s in schools)

    ids = [s.school_id for s in schools]
    assert ids == EXPECTED_SCHOOL_ORDER
    assert list_school_ids() == EXPECTED_SCHOOL_ORDER

    # Strict descending gradient from top C9 (SJTU 375) down to safe 985 (SCU 328)
    means = [s.cutoff_model.total_mean for s in schools]
    assert means == sorted(means, reverse=True)
    assert len(set(means)) == 10
    assert means[0] == pytest.approx(375.0)
    assert means[-1] == pytest.approx(328.0)

    # Tier coverage and 2023-2025 history validation
    tiers = {s.tier for s in schools}
    assert {"C9", "强985", "中上985", "中档985", "稳妥985"}.issubset(tiers)

    for school in schools:
        years = [entry.year for entry in school.history]
        assert years == [2023, 2024, 2025]
        assert set(school.cutoff_model.single_cutoffs.keys()) == set(Subject)
        assert school.cutoff_model.total_std > 0.0
        for entry in school.history:
            assert set(entry.single_cutoffs.keys()) == set(Subject)


def test_get_school_and_cutoff_spec_adapter(kb) -> None:
    zju = get_school("zju_cs_11408")
    assert zju.tier == "C9"
    assert zju.cutoff_model.total_mean == pytest.approx(372.0)
    assert zju.cutoff_model.single_cutoffs[Subject.MATH1] == pytest.approx(85.0)

    spec = to_cutoff_spec(zju)
    assert isinstance(spec, SchoolCutoffSpec)
    assert spec == get_school_spec("zju_cs_11408")
    assert spec.total_mean == pytest.approx(372.0)
    assert spec.single_cutoffs[Subject.CS408] == pytest.approx(85.0)

    with pytest.raises(KeyError, match="Unknown school_id"):
        get_school("nonexistent_school")

    # Verify Monte Carlo integration: same student has higher win rate at SCU than ZJU/SJTU
    states = _make_uniform_states(kb, mastery_level=0.78)
    mc_sjtu = run_monte_carlo(kb, states, get_school_spec("sjtu_cs_11408"), samples=5000, seed=42)
    mc_hust = run_monte_carlo(kb, states, get_school_spec("hust_cs_11408"), samples=5000, seed=42)
    mc_scu = run_monte_carlo(kb, states, get_school_spec("scu_cs_11408"), samples=5000, seed=42)

    assert mc_scu.win_rate > mc_hust.win_rate > mc_sjtu.win_rate


def test_load_schools_rejects_invalid_library(tmp_path: Path) -> None:
    bad_file = tmp_path / "bad_schools.json"
    bad_file.write_text(
        json.dumps(
            [
                {
                    "school_id": "broken_cs",
                    "school_name": "Broken",
                    "tier": "985",
                    "history": [],
                    "cutoff_model": {
                        "total_mean": 350.0,
                        "total_std": 8.0,
                        "single_cutoffs": {
                            "politics": 50.0,
                            "eng1": 50.0,
                            "math1": 80.0,
                            # missing cs408
                        },
                    },
                }
            ]
        ),
        encoding="utf-8",
    )
    with pytest.raises(SchoolValidationError, match="missing single_cutoffs"):
        load_schools(bad_file)


# --- 2. BayesianCalibrator Tests ---


def test_calibrator_initial_priors_and_closed_form_update() -> None:
    cal = BayesianCalibrator()
    biases = cal.get_subject_biases()
    scales = cal.get_uncertainty_scale()

    for subj in Subject:
        belief = cal.get_belief(subj)
        assert belief.mean_bias == 0.0
        assert belief.std == pytest.approx(DEFAULT_PRIOR_STDS[subj])
        assert belief.prior_std == pytest.approx(DEFAULT_PRIOR_STDS[subj])
        assert belief.obs_count == 0
        assert biases[subj] == 0.0
        assert scales[subj] == pytest.approx(1.0)

    # Verify exact conjugate Gaussian update formula
    update = cal.update_from_mock(
        Subject.MATH1,
        observed_score=90.0,
        expected_score=115.0,
        exam_max_score=150.0,
        reliability=1.0,
        exam_id="mock_w16",
        week=16,
    )
    prior_var = DEFAULT_PRIOR_STDS[Subject.MATH1] ** 2
    obs_var = DEFAULT_OBS_STDS[Subject.MATH1] ** 2
    expected_gain = prior_var / (prior_var + obs_var)
    expected_mean = expected_gain * (-25.0)
    expected_std = math.sqrt(1.0 / (1.0 / prior_var + 1.0 / obs_var))

    assert update.residual == pytest.approx(-25.0)
    assert update.kalman_gain == pytest.approx(expected_gain)
    assert update.posterior_mean == pytest.approx(expected_mean)
    assert update.posterior_std == pytest.approx(expected_std)
    assert update.obs_index == 1
    assert update.exam_id == "mock_w16"
    assert update.week == 16
    assert len(cal.history) == 1
    assert cal.get_subject_biases()[Subject.MATH1] == pytest.approx(expected_mean)


def test_mock_bomb_drops_bias_and_monte_carlo_win_rate(kb) -> None:
    # Effective mastery = retrievability * skill (~0.91 * 0.91 = 0.83) -> competitive for HUST/ZJU
    states = _make_uniform_states(kb, mastery_level=0.91)
    school = get_school_spec("hust_cs_11408")

    baseline = run_monte_carlo(kb, states, school, san=82.0, samples=5000, seed=2026)
    assert baseline.win_rate > 0.50

    cal = BayesianCalibrator()
    math_expected = baseline.subject_means[Subject.MATH1]
    cs_expected = baseline.subject_means[Subject.CS408]

    # Mock exam bomb: observed scores far below FSRS expectations
    u_math = cal.update_from_mock(
        Subject.MATH1,
        observed_score=max(0.0, math_expected - 32.0),
        expected_score=math_expected,
        exam_max_score=150.0,
    )
    u_cs = cal.update_from_mock(
        Subject.CS408,
        observed_score=max(0.0, cs_expected - 28.0),
        expected_score=cs_expected,
        exam_max_score=150.0,
    )

    assert u_math.posterior_mean < -12.0
    assert u_cs.posterior_mean < -12.0

    calibrated = run_monte_carlo(
        kb,
        states,
        school,
        san=82.0,
        samples=5000,
        seed=2026,
        subject_bias=cal.get_subject_biases(),
    )

    assert calibrated.p50 < baseline.p50 - 25.0
    assert calibrated.win_rate < baseline.win_rate - 0.30


def test_mock_outperformance_raises_bias_and_monte_carlo_win_rate(kb) -> None:
    # Effective mastery ~0.88 * 0.88 = 0.77 -> borderline for ZJU
    states = _make_uniform_states(kb, mastery_level=0.88)
    school = get_school_spec("zju_cs_11408")

    baseline = run_monte_carlo(kb, states, school, san=82.0, samples=5000, seed=2026)
    assert baseline.win_rate < 0.60

    cal = BayesianCalibrator()
    math_expected = baseline.subject_means[Subject.MATH1]
    cs_expected = baseline.subject_means[Subject.CS408]

    # Strong outperformance on both major subjects
    u_math = cal.update_from_mock(
        Subject.MATH1,
        observed_score=min(150.0, math_expected + 26.0),
        expected_score=math_expected,
        exam_max_score=150.0,
    )
    u_cs = cal.update_from_mock(
        Subject.CS408,
        observed_score=min(150.0, cs_expected + 24.0),
        expected_score=cs_expected,
        exam_max_score=150.0,
    )

    assert u_math.posterior_mean > 10.0
    assert u_cs.posterior_mean > 10.0

    calibrated = run_monte_carlo(
        kb,
        states,
        school,
        san=82.0,
        samples=5000,
        seed=2026,
        subject_bias=cal.get_subject_biases(),
    )

    assert calibrated.p50 > baseline.p50 + 20.0
    assert calibrated.win_rate > baseline.win_rate + 0.25


def test_uncertainty_contracts_monotonically_over_multiple_mocks() -> None:
    cal = BayesianCalibrator()
    stds = [cal.get_belief(Subject.CS408).std]
    scales = [cal.get_uncertainty_scale()[Subject.CS408]]

    mock_pairs = [
        (95.0, 110.0),
        (102.0, 112.0),
        (108.0, 115.0),
        (114.0, 118.0),
        (116.0, 120.0),
    ]
    for idx, (obs, exp) in enumerate(mock_pairs, start=1):
        cal.update_from_mock(Subject.CS408, obs, exp, exam_max_score=150.0, week=idx * 6)
        stds.append(cal.get_belief(Subject.CS408).std)
        scales.append(cal.get_uncertainty_scale()[Subject.CS408])

    for earlier, later in pairwise(stds):
        assert later < earlier
    for earlier, later in pairwise(scales):
        assert later < earlier

    assert cal.get_belief(Subject.CS408).obs_count == 5
    # Untested subjects retain full initial prior uncertainty scale (1.0)
    assert cal.get_uncertainty_scale()[Subject.POLITICS] == pytest.approx(1.0)
    assert cal.get_uncertainty_scale()[Subject.ENG1] == pytest.approx(1.0)


def test_mini_mock_scales_to_canonical_exam_scale() -> None:
    # Act I 100-pt Math1 Mini-Mock should rescale cleanly by 1.5x to 150-pt scale
    cal_mini = BayesianCalibrator()
    u_mini = cal_mini.update_from_mock(
        Subject.MATH1,
        observed_score=60.0,
        expected_score=80.0,
        exam_max_score=100.0,
        reliability=1.0,
    )

    cal_full = BayesianCalibrator()
    u_full = cal_full.update_from_mock(
        Subject.MATH1,
        observed_score=90.0,
        expected_score=120.0,
        exam_max_score=150.0,
        reliability=1.0,
    )

    assert u_mini.scale_factor == pytest.approx(1.5)
    assert u_mini.scaled_observed == pytest.approx(90.0)
    assert u_mini.scaled_expected == pytest.approx(120.0)
    assert u_mini.residual == pytest.approx(-30.0)
    assert u_mini.posterior_mean == pytest.approx(u_full.posterior_mean)
    assert u_mini.posterior_std == pytest.approx(u_full.posterior_std)

    # Reliability weighting: lower reliability shifts less and contracts less
    cal_low_rel = BayesianCalibrator()
    u_low_rel = cal_low_rel.update_from_mock(
        Subject.MATH1,
        observed_score=60.0,
        expected_score=80.0,
        exam_max_score=100.0,
        reliability=0.5,
    )
    assert abs(u_low_rel.posterior_mean) < abs(u_mini.posterior_mean)
    assert u_low_rel.posterior_std > u_mini.posterior_std

    # 100-pt subject with default exam_max_score=None uses 100-pt scale directly;
    # 50-pt Politics mini-mock scales by 2.0x to 100-pt scale
    cal_pol = BayesianCalibrator()
    u_eng = cal_pol.update_from_mock(Subject.ENG1, observed_score=62.0, expected_score=70.0)
    assert u_eng.exam_max_score == pytest.approx(100.0)
    assert u_eng.scale_factor == pytest.approx(1.0)
    assert u_eng.residual == pytest.approx(-8.0)

    u_pol = cal_pol.update_from_mock(
        Subject.POLITICS,
        observed_score=30.0,
        expected_score=40.0,
        exam_max_score=50.0,
    )
    assert u_pol.scale_factor == pytest.approx(2.0)
    assert u_pol.residual == pytest.approx(-20.0)


def test_outlier_clamping_and_json_audit_serialization() -> None:
    cal = BayesianCalibrator()
    u_neg = cal.update_from_mock(
        Subject.MATH1,
        observed_score=0.0,
        expected_score=150.0,
        exam_max_score=150.0,
    )
    assert u_neg.clamped is True
    assert u_neg.posterior_mean == pytest.approx(-35.0)
    assert cal.get_subject_biases()[Subject.MATH1] == pytest.approx(-35.0)

    cal_pos = BayesianCalibrator()
    u_pos = cal_pos.update_from_mock(
        Subject.CS408,
        observed_score=150.0,
        expected_score=0.0,
        exam_max_score=150.0,
    )
    assert u_pos.clamped is True
    assert u_pos.posterior_mean == pytest.approx(35.0)

    # Audit payload is cleanly JSON-serializable for run_log.json
    payload = cal.to_dict()
    encoded = json.dumps(payload, ensure_ascii=False)
    decoded = json.loads(encoded)
    assert decoded["subject_biases"]["math1"] == pytest.approx(-35.0)
    assert len(decoded["history"]) == 1
    assert "限幅" in decoded["history"][0]["summary"]
