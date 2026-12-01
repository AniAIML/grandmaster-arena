from __future__ import annotations

from typing import Any
from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=8, max_length=128)
    display_name: str | None = Field(default=None, max_length=80)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=255)  # email or username
    password: str = Field(min_length=1, max_length=128)


class GoogleCallbackRequest(BaseModel):
    code: str | None = None
    id_token: str | None = None


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirmRequest(BaseModel):
    email: EmailStr
    token: str = Field(min_length=8, max_length=255)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileUpdateRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    bio: str | None = Field(default=None, max_length=500)
    country_code: str | None = Field(default=None, max_length=8)
    board_theme: str | None = Field(default=None, max_length=32)
    piece_theme: str | None = Field(default=None, max_length=32)
    preferred_time_control: str | None = Field(default=None, max_length=16)


class MatchmakeRequest(BaseModel):
    time_control: str = Field(default="3+2", max_length=16)
    rated: bool = True


class PrivateGameCreateRequest(BaseModel):
    time_control: str = Field(default="5+3", max_length=16)
    rated: bool = False
    preferred_color: str = Field(default="random", pattern=r"^(w|b|random)$")


class FriendChallengeRequest(BaseModel):
    time_control: str = Field(default="3+2", max_length=16)
    rated: bool = True


class ComputerGameCompleteRequest(BaseModel):
    difficulty: str = Field(default="Intermediate", max_length=32)
    player_color: str = Field(default="w", pattern=r"^(w|b)$")
    time_control: str = Field(default="10+0", max_length=16)
    moves_uci: list[str] = Field(default_factory=list)
    result: str = Field(pattern=r"^(1-0|0-1|1/2-1/2)$")
    termination_reason: str = Field(default="CHECKMATE", max_length=40)


class MoveSubmitHttpRequest(BaseModel):
    move: str = Field(min_length=2, max_length=12)
    claim_draw: bool = False


class PositionEvalRequest(BaseModel):
    fen: str = Field(min_length=10, max_length=120)
    depth: int = Field(default=10, ge=1, le=20)


class CoachAskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=600)
    fen: str = Field(min_length=10, max_length=120)
    pgn: str = Field(default="", max_length=12000)
    player_color: str = Field(default="w", pattern=r"^(w|b)$")
    conversation_id: str | None = None
    game_id: str | None = None


class PuzzleAttemptRequest(BaseModel):
    solved: bool
    moves_played_uci: list[str] = Field(default_factory=list)
    hints_used: int = Field(default=0, ge=0, le=10)
    time_spent_ms: int = Field(default=0, ge=0, le=3_600_000)


class PuzzleValidateMoveRequest(BaseModel):
    fen: str = Field(min_length=10, max_length=120)
    move_index: int = Field(ge=0, le=30)
    move_uci: str = Field(min_length=4, max_length=6)


class FriendRequestCreate(BaseModel):
    username: str = Field(min_length=2, max_length=40)


class FriendRespondRequest(BaseModel):
    action: str = Field(pattern=r"^(ACCEPT|DECLINE)$")


class UserReportCreateRequest(BaseModel):
    reported_username: str = Field(min_length=2, max_length=40)
    game_id: str | None = None
    reason: str = Field(min_length=3, max_length=80)
    details: str = Field(default="", max_length=1000)


class TournamentCreateRequest(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    description: str = Field(default="", max_length=600)
    format: str = Field(default="SWISS", pattern=r"^(SWISS|KNOCKOUT)$")
    time_control: str = Field(default="3+2", max_length=16)
    max_players: int = Field(default=16, ge=2, le=64)
    total_rounds: int = Field(default=4, ge=1, le=9)


class AdminUserPatchRequest(BaseModel):
    role: str | None = Field(default=None, pattern=r"^(PLAYER|MODERATOR|ADMIN)$")
    is_banned: bool | None = None
    title: str | None = Field(default=None, max_length=12)


class AdminPuzzleCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    fen: str = Field(min_length=10, max_length=120)
    moves_uci: str = Field(min_length=4, max_length=255)
    rating: int = Field(default=1400, ge=400, le=3200)
    difficulty: str = Field(default="MEDIUM", pattern=r"^(EASY|MEDIUM|HARD|MASTER)$")
    themes_csv: str = Field(default="tactics", max_length=255)
    is_daily: bool = False


class AdminReportPatchRequest(BaseModel):
    status: str = Field(pattern=r"^(OPEN|REVIEWED|DISMISSED|ACTIONED)$")
    admin_notes: str = Field(default="", max_length=600)
    ban_reported_user: bool = False
