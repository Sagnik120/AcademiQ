import uuid
from fastapi import HTTPException


def to_uuid(val, what: str = "Resource") -> uuid.UUID:
    """Parses an id from a URL or payload; a malformed id is treated as not found."""
    if isinstance(val, uuid.UUID):
        return val
    try:
        return uuid.UUID(str(val))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(status_code=404, detail=f"{what} not found")


def enum_value(val):
    return val.value if hasattr(val, "value") else val


def num(val):
    return float(val) if val is not None else None
