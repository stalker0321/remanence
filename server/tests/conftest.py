import pytest

# Shared test helper module (also loaded as a plugin by Postgres-backed tests).
pytest.register_assert_rewrite("account_seed")

from remanence.api.rate_limit import reset_rate_limiters


@pytest.fixture(autouse=True)
def _fresh_rate_limiters():
    reset_rate_limiters()
    yield
