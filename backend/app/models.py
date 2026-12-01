from __future__ import annotations

import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base

INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index("ix_users_role", "role"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    username: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="PLAYER")  # PLAYER | MODERATOR | ADMIN
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_banned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reset_token_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    reset_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    profile: Mapped["Profile"] = relationship("Profile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    ratings: Mapped[list["Rating"]] = relationship("Rating", back_populates="user", cascade="all, delete-orphan")
    achievements: Mapped[list["UserAchievement"]] = relationship("UserAchievement", back_populates="user", cascade="all, delete-orphan")


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    bio: Mapped[str] = mapped_column(Text, nullable=False, default="")
    country_code: Mapped[str] = mapped_column(String(8), nullable=False, default="IN")
    avatar_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    title: Mapped[str | None] = mapped_column(String(12), nullable=True)  # GM | IM | FM | CM | NM | WGM
    board_theme: Mapped[str] = mapped_column(String(32), nullable=False, default="royal_gold")
    piece_theme: Mapped[str] = mapped_column(String(32), nullable=False, default="neo_crown")
    preferred_time_control: Mapped[str] = mapped_column(String(16), nullable=False, default="3+2")
    streak_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_puzzle_date: Mapped[str | None] = mapped_column(String(12), nullable=True)
    total_games: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    losses: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    draws: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    user: Mapped["User"] = relationship("User", back_populates="profile")


class Rating(Base):
    __tablename__ = "ratings"
    __table_args__ = (
        UniqueConstraint("user_id", "category", name="uq_ratings_user_category"),
        Index("ix_ratings_category_score", "category", "rating"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)  # bullet | blitz | rapid | classical | puzzle
    rating: Mapped[float] = mapped_column(Float, nullable=False, default=1200.0)
    rd: Mapped[float] = mapped_column(Float, nullable=False, default=350.0)
    volatility: Mapped[float] = mapped_column(Float, nullable=False, default=0.06)
    peak_rating: Mapped[float] = mapped_column(Float, nullable=False, default=1200.0)
    games_played: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    losses: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    draws: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    rating_history_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user: Mapped["User"] = relationship("User", back_populates="ratings")


class Tournament(Base):
    __tablename__ = "tournaments"
    __table_args__ = (
        Index("ix_tournaments_status_starts", "status", "starts_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    format: Mapped[str] = mapped_column(String(20), nullable=False, default="SWISS")  # SWISS | KNOCKOUT
    category: Mapped[str] = mapped_column(String(20), nullable=False, default="blitz")
    time_control: Mapped[str] = mapped_column(String(16), nullable=False, default="3+2")
    initial_time_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=180_000)
    increment_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=2_000)
    max_players: Mapped[int] = mapped_column(Integer, nullable=False, default=16)
    total_rounds: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    current_round: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="REGISTRATION")  # REGISTRATION | ACTIVE | COMPLETED | CANCELLED
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    pairings_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    players: Mapped[list["TournamentPlayer"]] = relationship("TournamentPlayer", back_populates="tournament", cascade="all, delete-orphan")


class TournamentPlayer(Base):
    __tablename__ = "tournament_players"
    __table_args__ = (
        UniqueConstraint("tournament_id", "user_id", name="uq_tournament_player"),
        Index("ix_tournament_standings", "tournament_id", "score", "buchholz"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tournament_id: Mapped[str] = mapped_column(String(36), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    seed_rating: Mapped[float] = mapped_column(Float, nullable=False, default=1200.0)
    score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    buchholz: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    draws: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    losses: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    eliminated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    final_rank: Mapped[int | None] = mapped_column(Integer, nullable=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    tournament: Mapped["Tournament"] = relationship("Tournament", back_populates="players")
    user: Mapped["User"] = relationship("User")


class Game(Base):
    __tablename__ = "games"
    __table_args__ = (
        Index("ix_games_status_created", "status", "created_at"),
        Index("ix_games_white_user", "white_user_id"),
        Index("ix_games_black_user", "black_user_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    mode: Mapped[str] = mapped_column(String(20), nullable=False, default="ONLINE")  # ONLINE | FRIEND | COMPUTER | TOURNAMENT
    category: Mapped[str] = mapped_column(String(20), nullable=False, default="blitz")
    time_control: Mapped[str] = mapped_column(String(16), nullable=False, default="3+2")
    initial_time_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=180_000)
    increment_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=2_000)
    rated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    room_code: Mapped[str | None] = mapped_column(String(16), unique=True, nullable=True, index=True)

    white_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    black_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    bot_difficulty: Mapped[str | None] = mapped_column(String(24), nullable=True)  # Beginner..Grandmaster

    status: Mapped[str] = mapped_column(String(20), nullable=False, default="WAITING")  # WAITING | ACTIVE | COMPLETED | ABORTED
    result: Mapped[str] = mapped_column(String(12), nullable=False, default="*")  # 1-0 | 0-1 | 1/2-1/2 | *
    termination_reason: Mapped[str | None] = mapped_column(String(40), nullable=True)

    current_fen: Mapped[str] = mapped_column(String(120), nullable=False, default=INITIAL_FEN)
    pgn: Mapped[str] = mapped_column(Text, nullable=False, default="")
    eco_code: Mapped[str | None] = mapped_column(String(8), nullable=True)
    opening_name: Mapped[str | None] = mapped_column(String(140), nullable=True)

    active_turn: Mapped[str] = mapped_column(String(2), nullable=False, default="w")
    white_time_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=180_000)
    black_time_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=180_000)
    last_move_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    draw_offered_by: Mapped[str | None] = mapped_column(String(2), nullable=True)  # 'w' | 'b' | None

    white_rating_before: Mapped[float | None] = mapped_column(Float, nullable=True)
    black_rating_before: Mapped[float | None] = mapped_column(Float, nullable=True)
    white_rating_delta: Mapped[float | None] = mapped_column(Float, nullable=True)
    black_rating_delta: Mapped[float | None] = mapped_column(Float, nullable=True)

    tournament_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("tournaments.id", ondelete="SET NULL"), nullable=True)
    tournament_round: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cheat_risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    white_user: Mapped["User | None"] = relationship("User", foreign_keys=[white_user_id])
    black_user: Mapped["User | None"] = relationship("User", foreign_keys=[black_user_id])
    moves: Mapped[list["GameMove"]] = relationship("GameMove", back_populates="game", order_by="GameMove.ply", cascade="all, delete-orphan")
    analysis: Mapped["GameAnalysis | None"] = relationship("GameAnalysis", back_populates="game", uselist=False, cascade="all, delete-orphan")


class GameMove(Base):
    __tablename__ = "game_moves"
    __table_args__ = (
        UniqueConstraint("game_id", "ply", name="uq_game_moves_ply"),
        Index("ix_game_moves_game_id", "game_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    game_id: Mapped[str] = mapped_column(String(36), ForeignKey("games.id", ondelete="CASCADE"), nullable=False)
    ply: Mapped[int] = mapped_column(Integer, nullable=False)
    move_number: Mapped[int] = mapped_column(Integer, nullable=False)
    color: Mapped[str] = mapped_column(String(2), nullable=False)  # w | b
    uci: Mapped[str] = mapped_column(String(8), nullable=False)
    san: Mapped[str] = mapped_column(String(16), nullable=False)
    fen_after: Mapped[str] = mapped_column(String(120), nullable=False)
    clock_ms_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    move_time_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    eval_cp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_mate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    classification: Mapped[str | None] = mapped_column(String(24), nullable=True)
    best_move_uci: Mapped[str | None] = mapped_column(String(8), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    game: Mapped["Game"] = relationship("Game", back_populates="moves")


class Friendship(Base):
    __tablename__ = "friendships"
    __table_args__ = (
        UniqueConstraint("requester_id", "addressee_id", name="uq_friendship_pair"),
        Index("ix_friendships_addressee", "addressee_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    requester_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    addressee_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")  # PENDING | ACCEPTED | BLOCKED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    requester: Mapped["User"] = relationship("User", foreign_keys=[requester_id])
    addressee: Mapped["User"] = relationship("User", foreign_keys=[addressee_id])


class Puzzle(Base):
    __tablename__ = "puzzles"
    __table_args__ = (
        Index("ix_puzzles_difficulty_rating", "difficulty", "rating"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    fen: Mapped[str] = mapped_column(String(120), nullable=False)
    moves_uci: Mapped[str] = mapped_column(String(255), nullable=False)  # space-separated winning line starting with side to move in FEN
    rating: Mapped[int] = mapped_column(Integer, nullable=False, default=1400)
    rd: Mapped[float] = mapped_column(Float, nullable=False, default=85.0)
    difficulty: Mapped[str] = mapped_column(String(20), nullable=False, default="MEDIUM")  # EASY | MEDIUM | HARD | MASTER
    themes_csv: Mapped[str] = mapped_column(String(255), nullable=False, default="tactics")  # fork,pin,skewer,checkmate,sacrifice,backrank,endgame
    opening_tags: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    is_daily: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    daily_date: Mapped[str | None] = mapped_column(String(12), unique=True, nullable=True)
    plays_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    solves_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class PuzzleAttempt(Base):
    __tablename__ = "puzzle_attempts"
    __table_args__ = (
        Index("ix_puzzle_attempts_user_time", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    puzzle_id: Mapped[int] = mapped_column(Integer, ForeignKey("puzzles.id", ondelete="CASCADE"), nullable=False)
    solved: Mapped[bool] = mapped_column(Boolean, nullable=False)
    moves_played_uci: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    hints_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    time_spent_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    rating_before: Mapped[float] = mapped_column(Float, nullable=False, default=1200.0)
    rating_after: Mapped[float] = mapped_column(Float, nullable=False, default=1200.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    puzzle: Mapped["Puzzle"] = relationship("Puzzle")


class Achievement(Base):
    __tablename__ = "achievements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    icon: Mapped[str] = mapped_column(String(40), nullable=False, default="trophy")
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="gameplay")
    xp_points: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    threshold: Mapped[int] = mapped_column(Integer, nullable=False, default=1)


class UserAchievement(Base):
    __tablename__ = "user_achievements"
    __table_args__ = (
        UniqueConstraint("user_id", "achievement_id", name="uq_user_achievement"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    achievement_id: Mapped[int] = mapped_column(Integer, ForeignKey("achievements.id", ondelete="CASCADE"), nullable=False)
    unlocked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    user: Mapped["User"] = relationship("User", back_populates="achievements")
    achievement: Mapped["Achievement"] = relationship("Achievement")


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_unread", "user_id", "is_read", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[str] = mapped_column(String(32), nullable=False)  # CHALLENGE | FRIEND_REQUEST | TOURNAMENT | ACHIEVEMENT | ANALYSIS_READY | SYSTEM
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    action_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class GameAnalysis(Base):
    __tablename__ = "game_analysis"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    game_id: Mapped[str] = mapped_column(String(36), ForeignKey("games.id", ondelete="CASCADE"), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="QUEUED")  # QUEUED | RUNNING | COMPLETED | FAILED
    engine_name: Mapped[str] = mapped_column(String(64), nullable=False, default="Stockfish UCI")
    engine_depth: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    white_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    black_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    white_summary_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    black_summary_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    eval_series_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    move_breakdown_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    key_moments_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    opening_eco: Mapped[str | None] = mapped_column(String(8), nullable=True)
    opening_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    game: Mapped["Game"] = relationship("Game", back_populates="analysis")


class AiConversation(Base):
    __tablename__ = "ai_conversations"
    __table_args__ = (
        Index("ix_ai_conversations_user_updated", "user_id", "updated_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    game_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("games.id", ondelete="SET NULL"), nullable=True)
    title: Mapped[str] = mapped_column(String(140), nullable=False, default="Position Coaching")
    fen_context: Mapped[str] = mapped_column(String(120), nullable=False, default=INITIAL_FEN)
    player_color: Mapped[str] = mapped_column(String(2), nullable=False, default="w")
    messages_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    request_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class UserReport(Base):
    __tablename__ = "user_reports"
    __table_args__ = (
        Index("ix_user_reports_status_created", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    reporter_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reported_user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    game_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("games.id", ondelete="SET NULL"), nullable=True)
    reason: Mapped[str] = mapped_column(String(80), nullable=False)
    details: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="OPEN")  # OPEN | REVIEWED | DISMISSED | ACTIONED
    admin_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    reporter: Mapped["User"] = relationship("User", foreign_keys=[reporter_id])
    reported_user: Mapped["User"] = relationship("User", foreign_keys=[reported_user_id])


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str] = mapped_column(String(40), nullable=False)
    target_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    metadata_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
