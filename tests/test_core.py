import numpy as np
import torch

from controllers.traffic_router import RoadNetwork, RouteStabilityGuard, target_share
from controllers.traffic_simulator import TrafficSimulator
from dataset.synthetic import generate
from dataset.traffic_dataset import F_IN, Scaler, make_splits
from model.mamba_block import MambaBlock
from model.st_mamba import STMamba
from utils.metrics import masked_mae, masked_mape

W = generate(n_nodes=20, days=14, seed=1)


def test_mamba_is_causal():
    torch.manual_seed(0)
    m = MambaBlock(16).eval()
    x = torch.randn(2, 10, 16)
    y1 = m(x)
    x2 = x.clone()
    x2[:, 6:] += 5.0                                  # change only the future
    y2 = m(x2)
    assert torch.allclose(y1[:, :6], y2[:, :6], atol=1e-5)
    assert not torch.allclose(y1[:, 8:], y2[:, 8:])


def test_graph_connected_and_symmetric():
    A = W["adj"]
    assert (A == A.T).all()
    reach = np.linalg.matrix_power(A + np.eye(len(A)), len(A)) > 0
    assert reach.all()


def test_windows_do_not_leak_across_splits():
    sets, scaler, b = make_splits(W)
    raw = W["data"][..., 0]
    tr = sets["train"]
    X, Y = tr[len(tr) - 1]
    assert X.shape == (12, 20, F_IN) and Y.shape == (12, 20)
    # last train target equals the final 12 rows of the train split
    np.testing.assert_allclose(Y.numpy(), raw[b["train"][0]:b["train"][1]][-12:], rtol=1e-6)
    assert scaler.mean == Scaler.fit(raw[:b["train"][1]]).mean


def test_masked_metrics_ignore_missing():
    true = torch.tensor([[0.0, 50.0]])
    pred = torch.tensor([[999.0, 40.0]])
    assert masked_mae(pred, true).item() == 10.0
    assert abs(masked_mape(pred, true).item() - 20.0) < 1e-4


def test_model_shapes_and_backward():
    sets, *_ = make_splits(W)
    X, Y = sets["train"][0]
    X = X.unsqueeze(0).repeat(3, 1, 1, 1)
    for kw in ({}, {"use_graph": False}, {"dynamic_graph": False}):
        m = STMamba(W["adj"], F_IN, 16, 2, **kw)
        mean, logb = m(X)
        assert mean.shape == (3, 12, 20) and logb.shape == (3, 12, 20)
        (mean.mean() + logb.mean()).backward()


def test_router_paths_and_guard():
    net = RoadNetwork(W["dist"])
    cost = np.ones(20)
    routes = net.two_paths(cost, 0, 15)
    p = routes[0][0]
    assert p[0] == 0 and p[-1] == 15
    for a, b in zip(p[:-1], p[1:]):
        assert W["adj"][a, b] == 1
    g = RouteStabilityGuard(1, initial=0.75, max_change=0.15)
    assert abs(g.smooth(0, 0.0) - 0.60) < 1e-9          # rate-limited, not a jump to 0
    assert abs(target_share(10, 10) - 0.5) < 1e-9 and target_share(10, 30) > 0.9


def test_simulator_load_slows_traffic_and_decays():
    sim = TrafficSimulator(W["dist"], np.ones(20))
    base = np.full(20, 60.0)
    v = sim.step(base, np.r_[np.full(1, 3.0), np.zeros(19)])
    assert v[0] < 60 and (v[1:] == 60).all()
    v2 = sim.step(base, np.zeros(20))
    assert v[0] < v2[0] < 60


def test_marginal_cost_exceeds_private_cost_under_load():
    import numpy as np
    from controllers.policies import MarginalSplit
    from controllers.traffic_router import RoadNetwork
    from controllers.traffic_simulator import TrafficSimulator
    dist = np.array([[0, 1.0, 0], [1.0, 0, 1.0], [0, 1.0, 0]])
    sim = TrafficSimulator(dist, np.ones(3))
    sim.q = np.array([0.0, 1.5, 0.3])
    pol = MarginalSplit(RoadNetwork(dist), sim, [(0, 2)])
    speeds = sim.speeds(np.full(3, 60.0))
    private = sim.node_minutes(speeds)
    marginal = pol._od_cost(0, 0, speeds, None)
    assert np.allclose(marginal[0], private[0])          # empty road: no externality
    assert (marginal[1:] > private[1:]).all()            # loaded roads cost more socially
