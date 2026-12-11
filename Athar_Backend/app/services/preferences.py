"""User settings (Appearance + Notifications). Defaults are our assumption - the mock-up does not show the initial switch states."""
import copy
import json
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import BaseModel, field_validator
from ..models import User

DEFAULTS = {
    "appearance": {"language": "en", "time_zone": "Africa/Cairo", "date_format": "DD/MM/YYYY",
                   "default_page": "business-overview", "theme": "light", "show_tips": True},
    "notifications": {"analysis_results": {"in_app": True, "email": True},
                      "personalized_recommendations": {"in_app": True, "email": False},
                      "team_activity": {"in_app": True, "email": False},
                      "product_news": {"in_app": False, "email": False}},
}
OPTIONS = {
    "language": [{"value": "en", "label": "English"}],
    "date_format": [{"value": "DD/MM/YYYY", "label": "DD / MM / YYYY"}, {"value": "MM/DD/YYYY", "label": "MM / DD / YYYY"},
                    {"value": "YYYY-MM-DD", "label": "YYYY-MM-DD"}],
    "default_page": [{"value": "business-overview", "label": "Business overview"}, {"value": "customer-analysis", "label": "Customer analysis"},
                     {"value": "segment-profiles", "label": "Segment profiles"}, {"value": "recommendations", "label": "Recommendations"}],
    "theme": [{"value": "light", "label": "Light"}, {"value": "dark", "label": "Dark"}, {"value": "auto", "label": "Auto"}],
}
NOTIFICATION_LABELS = {
    "analysis_results": ("Analysis results", "Know when customer analysis is ready."),
    "personalized_recommendations": ("Personalized recommendations", "Receive suggestions for your customer segments."),
    "team_activity": ("Team activity", "Get updates about workspace access and settings."),
    "product_news": ("Product news & updates", "Stay up to date with the latest features."),
}


class AppearancePatch(BaseModel):
    language: Literal["en"] | None = None
    time_zone: str | None = None
    date_format: Literal["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] | None = None
    default_page: Literal["business-overview", "customer-analysis", "segment-profiles", "recommendations"] | None = None
    theme: Literal["light", "dark", "auto"] | None = None
    show_tips: bool | None = None

    @field_validator("time_zone")
    @classmethod
    def real_zone(cls, v):
        if v is None:
            return v
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            raise ValueError("Unknown time zone, for example Africa/Cairo")
        return v


class ChannelPatch(BaseModel):
    in_app: bool | None = None
    email: bool | None = None


class NotificationsPatch(BaseModel):
    analysis_results: ChannelPatch | None = None
    personalized_recommendations: ChannelPatch | None = None
    team_activity: ChannelPatch | None = None
    product_news: ChannelPatch | None = None


class SettingsPatch(BaseModel):
    appearance: AppearancePatch | None = None
    notifications: NotificationsPatch | None = None


def get_prefs(user: User) -> dict:
    out = copy.deepcopy(DEFAULTS)
    stored = json.loads(user.preferences_json or "{}")
    out["appearance"].update(stored.get("appearance", {}))
    for key, channels in stored.get("notifications", {}).items():
        if key in out["notifications"]:
            out["notifications"][key].update(channels)
    return out


def apply_patch(user: User, patch: SettingsPatch) -> dict:
    prefs = get_prefs(user)
    data = patch.model_dump(exclude_none=True)
    prefs["appearance"].update(data.get("appearance", {}))
    for key, channels in data.get("notifications", {}).items():
        prefs["notifications"][key].update(channels)
    user.preferences_json = json.dumps(prefs)
    return prefs


def reset_prefs(user: User) -> dict:
    user.preferences_json = "{}"
    return get_prefs(user)


def display_summary(prefs: dict) -> dict:
    a = prefs["appearance"]
    fmt = next(o["label"] for o in OPTIONS["date_format"] if o["value"] == a["date_format"])
    return {"language_and_zone": f"English · {a['time_zone']}", "format_and_theme": f"{fmt} · {a['theme'].capitalize()} theme"}
