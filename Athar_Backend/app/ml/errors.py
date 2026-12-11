class AnalysisError(Exception):
    """Raised when the analysis cannot finish. `code` is shown to the frontend (e.g. KMEANS_INSUFFICIENT_SAMPLES)."""

    def __init__(self, code: str, message: str, hints: list[str] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.hints = hints or []

    def to_dict(self) -> dict:
        return {"code": self.code, "message": self.message, "hints": self.hints}
