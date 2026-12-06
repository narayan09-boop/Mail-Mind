class GoogleReconnectRequired(Exception):
    """The stored Google credentials are missing, unreadable, revoked or expired.

    Never fall back to demo data when this happens: tell the user to reconnect instead.
    """

    def __init__(self, message: str = "Your Google account needs to be reconnected. Please sign in with Google again."):
        super().__init__(message)
        self.message = message


class GoogleOAuthError(Exception):
    """Google sign-in failed. `code` is a short, user-safe error code for the frontend."""

    def __init__(self, code: str = "login_failed", log_detail: str = ""):
        super().__init__(code)
        self.code = code
        self.log_detail = log_detail
