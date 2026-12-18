from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Speed = Annotated[float, Field(ge=0, le=150, allow_inf_nan=False, strict=True)]


class ForecastRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    model_id: str = Field(min_length=1, max_length=100)
    network_id: str = Field(min_length=1, max_length=100)
    sensor_ids: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(min_length=1, max_length=512)
    observed_at: datetime
    speeds: list[list[Speed | None]] = Field(min_length=12, max_length=12)
    units: Literal['mph'] = 'mph'
    interval_level: Literal[0.5, 0.8, 0.9] = 0.8

    @field_validator('observed_at')
    @classmethod
    def aligned_timestamp(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError('observed_at must include a UTC offset')
        if value.second or value.microsecond or value.minute % 5:
            raise ValueError('observed_at must be aligned to a five-minute boundary')
        return value

    @field_validator('speeds')
    @classmethod
    def bounded_rows(cls, value):
        if any(not 1 <= len(row) <= 512 for row in value):
            raise ValueError('Each row must contain 1–512 speeds')
        return value


class RoutingDecision(BaseModel):
    expert_id: str
    expert_sha256: str
    reason: Literal['xgboost', 'onset_rule', 'incomplete_history']
    mamba_score: float | None
    threshold: float
    required_gain_mph: float


class ForecastResponse(BaseModel):
    request_id: str
    model_id: str
    artifact_sha256: str
    network_id: str
    data_kind: str
    observed_at: datetime
    forecast_timestamps: list[datetime]
    sensor_ids: list[str]
    units: str
    point: list[list[float]]
    lower: list[list[float]] | None
    upper: list[list[float]] | None
    interval_method: str
    nominal_coverage: float | None
    input_missing_fraction: float
    warnings: list[str]
    silent_sensor_ids: list[str] | None = None
    slow_probability: list[list[float]] | None = None
    slow_threshold_mph: float | None = None
    routing: RoutingDecision | None = None
