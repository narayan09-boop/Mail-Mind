import base64
from datetime import datetime, timezone
from email.header import decode_header
import re
from typing import Dict, Any, List, Optional, Tuple
from backend.app.utils.email_security import sanitize_header_text


def decode_mime_header(header_value: Optional[str]) -> str:
    """Decodes MIME encoded header strings (e.g. =?UTF-8?B?...?=).

    Encoded words can hide line breaks; they are removed here so a decoded subject can never
    inject headers when it is reused in a reply ("Re: <subject>").
    """
    if not header_value:
        return ""
    try:
        decoded_parts = decode_header(header_value)
        result = []
        for content, encoding in decoded_parts:
            if isinstance(content, bytes):
                encoding = encoding or "utf-8"
                try:
                    result.append(content.decode(encoding, errors="replace"))
                except Exception:
                    result.append(content.decode("utf-8", errors="replace"))
            else:
                result.append(str(content))
        return sanitize_header_text(" ".join(result), max_length=2000)
    except Exception:
        return sanitize_header_text(header_value, max_length=2000)


def parse_email_address(raw_address: Optional[str]) -> Tuple[str, str]:
    """Parses 'Name <email@domain.com>' or 'email@domain.com' into (name, email)."""
    if not raw_address:
        return "", ""
    match = re.match(r"^(.*?)\s*<([a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)>$", raw_address.strip())
    if match:
        name = match.group(1).strip().strip('"').strip("'")
        email = match.group(2).strip().lower()
        return name, email
    clean_email = raw_address.strip().lower()
    return clean_email.split("@")[0].title(), clean_email


def clean_html_to_text(html_content: str) -> str:
    """Strips HTML tags and normalizes whitespace while preserving line structure."""
    if not html_content:
        return ""
    # Remove script and style elements
    cleaned = re.sub(r"<(script|style).*?>.*?</\1>", "", html_content, flags=re.DOTALL | re.IGNORECASE)
    # Replace breaks and paragraphs with newlines
    cleaned = re.sub(r"<br\s*/?>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"</p>", "\n\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"</div>", "\n", cleaned, flags=re.IGNORECASE)
    # Remove remaining HTML tags
    cleaned = re.sub(r"<[^>]+>", "", cleaned)
    # Normalize multiple whitespace characters
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n\s*\n+", "\n\n", cleaned)
    return cleaned.strip()


def extract_payload_data(payload: Dict[str, Any]) -> Tuple[str, str]:
    """Recursively extracts plain text and HTML content from a Gmail API payload object."""
    plain_text = ""
    html_content = ""

    mime_type = payload.get("mimeType", "")
    body_data = payload.get("body", {}).get("data")

    if body_data:
        try:
            decoded = base64.urlsafe_b64decode(body_data).decode("utf-8", errors="replace")
            if "text/plain" in mime_type:
                plain_text = decoded
            elif "text/html" in mime_type:
                html_content = decoded
        except Exception:
            pass

    # Check multipart children
    parts = payload.get("parts", [])
    for part in parts:
        p_text, p_html = extract_payload_data(part)
        if p_text and not plain_text:
            plain_text = p_text
        if p_html and not html_content:
            html_content = p_html

    if not plain_text and html_content:
        plain_text = clean_html_to_text(html_content)

    return plain_text.strip(), html_content.strip()


def parse_gmail_message(message_data: Dict[str, Any]) -> Dict[str, Any]:
    """Parses raw Gmail API response dictionary into standardized MailMind dictionary."""
    gmail_id = message_data.get("id", "")
    gmail_thread_id = message_data.get("threadId", "")
    snippet = message_data.get("snippet", "")
    internal_date_ms = int(message_data.get("internalDate", "0"))
    
    if internal_date_ms > 0:
        received_at = datetime.fromtimestamp(internal_date_ms / 1000.0, tz=timezone.utc)
    else:
        received_at = datetime.now(timezone.utc)

    payload = message_data.get("payload", {})
    raw_headers = payload.get("headers", [])
    headers = {h.get("name", ""): h.get("value", "") for h in raw_headers}

    subject = decode_mime_header(headers.get("Subject", "No Subject"))
    raw_from = headers.get("From", "")
    sender_name, sender_email = parse_email_address(decode_mime_header(raw_from))

    # Parse recipients
    raw_to = headers.get("To", "")
    recipients = [parse_email_address(addr)[1] for addr in raw_to.split(",") if addr.strip()]
    
    raw_cc = headers.get("Cc", "")
    cc_recipients = [parse_email_address(addr)[1] for addr in raw_cc.split(",") if addr.strip()]

    label_ids = message_data.get("labelIds", [])
    is_unread = "UNREAD" in label_ids
    is_starred = "STARRED" in label_ids

    body_text, body_html = extract_payload_data(payload)
    if not body_text and snippet:
        body_text = snippet

    return {
        "gmail_message_id": gmail_id,
        "gmail_thread_id": gmail_thread_id,
        "subject": subject,
        "sender_name": sender_name,
        "sender_email": sender_email,
        "recipient_emails": recipients,
        "cc_emails": cc_recipients,
        "snippet": snippet,
        "body_text": body_text,
        "body_html": body_html,
        "received_at": received_at,
        "is_unread": is_unread,
        "is_starred": is_starred,
    }
