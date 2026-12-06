"""Helpers that keep untrusted text from breaking out of email headers.

Email headers are separated by line breaks, so any CR/LF that reaches a header value
lets the sender of that text add headers of their own (for example a hidden Bcc).
"""
import re
from email.utils import getaddresses
from typing import Iterable, List, Optional, Union

from email_validator import EmailNotValidError, validate_email

MAX_RECIPIENTS = 50
MAX_HEADER_LENGTH = 900

# CR, LF and every other ASCII control character, plus Unicode line/paragraph separators.
_CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f  \u0085]")


class InvalidEmailInput(ValueError):
    """Raised for recipients or header values that cannot be safely sent. Message is user-safe."""


def sanitize_header_text(value: Optional[str], max_length: int = MAX_HEADER_LENGTH) -> str:
    """Replace line breaks and control characters with spaces and collapse whitespace."""
    if not value:
        return ""
    cleaned = _CONTROL_CHARS.sub(" ", str(value))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_length]


def has_line_break(value: Optional[str]) -> bool:
    return bool(value) and bool(_CONTROL_CHARS.search(value))


def parse_address_list(value: Union[str, Iterable[str], None], field: str = "recipient") -> List[str]:
    """Validate one or more addresses ("a@x.com", "Name <a@x.com>", comma separated or a list).

    Returns the bare, normalised addresses. Raises InvalidEmailInput on anything unsafe.
    """
    if value is None:
        return []
    raw_items = [value] if isinstance(value, str) else [str(v) for v in value]

    addresses: List[str] = []
    for raw in raw_items:
        if has_line_break(raw):
            raise InvalidEmailInput(f"The {field} address contains invalid characters.")
        for _name, addr in getaddresses([raw]):
            addr = (addr or "").strip()
            if not addr:
                continue
            try:
                result = validate_email(addr, check_deliverability=False)
            except EmailNotValidError:
                raise InvalidEmailInput(f"'{sanitize_header_text(addr, 120)}' is not a valid {field} address.")
            addresses.append(result.normalized)

    if len(addresses) > MAX_RECIPIENTS:
        raise InvalidEmailInput(f"Too many {field} addresses (maximum {MAX_RECIPIENTS}).")
    return addresses
