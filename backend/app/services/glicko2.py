from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.models import Achievement, Notification, Profile, Rating, UserAchievement

GLICKO2_SCALE = 173.7178
DEFAULT_TAU = 0.5
CATEGORIES = ("bullet", "blitz", "rapid", "classical", "puzzle")


@dataclass
class GlickoState:
    rating: float = 1200.0
    rd: float = 350.0
    volatility: float = 0.06


def _g(phi: float) -> float:
    return 1.0 / math.sqrt(1.0 + 3.0 * (phi * phi) / (math.pi * math.pi))


def _e(mu: float, mu_j: float, phi_j: float) -> float:
    return 1.0 / (1.0 + math.exp(-_g(phi_j) * (mu - mu_j)))


def calculate_glicko2_update(
    player: GlickoState,
    opponent: GlickoState,
    score: float,  # 1.0 win, 0.5 draw, 0.0 loss
    tau: float = DEFAULT_TAU,
) -> GlickoState:
    """
    Exact Mark Glickman Glicko-2 single-game rating update with Illinois volatility convergence.
    """
    mu = (player.rating - 1500.0) / GLICKO2_SCALE
    phi = max(player.rd, 30.0) / GLICKO2_SCALE
    sigma = max(player.volatility, 0.01)

    mu_j = (opponent.rating - 1500.0) / GLICKO2_SCALE
    phi_j = max(opponent.rd, 30.0) / GLICKO2_SCALE

    g_j = _g(phi_j)
    e_val = _e(mu, mu_j, phi_j)
    v = 1.0 / (g_j * g_j * e_val * (1.0 - e_val))
    delta = v * g_j * (score - e_val)

    a = math.log(sigma * sigma)
    eps = 1e-6

    def f(x: float) -> float:
        ex = math.exp(x)
        num = ex * (delta * delta - phi * phi - v - ex)
        den = 2.0 * ((phi * phi + v + ex) ** 2)
        return (num / den) - ((x - a) / (tau * tau))

    big_a = a
    if delta * delta > phi * phi + v:
        big_b = math.log(delta * delta - phi * phi - v)
    else:
        k = 1
        while f(a - k * tau) < 0 and k < 50:
            k += 1
        big_b = a - k * tau

    f_a = f(big_a)
    f_b = f(big_b)
    iters = 0
    while abs(big_b - big_a) > eps and iters < 60:
        iters += 1
        big_c = big_a + (big_a - big_b) * f_a / (f_b - f_a)
        f_c = f(big_c)
        if f_c * f_b <= 0:
            big_a = big_b
            f_a = f_b
        else:
            f_a /= 2.0
        big_b = big_c
        f_b = f_c

    new_sigma = math.exp(big_a / 2.0)
    phi_star = math.sqrt(phi * phi + new_sigma * new_sigma)
    new_phi = 1.0 / math.sqrt((1.0 / (phi_star * phi_star)) + (1.0 / v))
    new_mu = mu + new_phi * new_phi * g_j * (score - e_val)

    new_rating = round(max(100.0, 1500.0 + GLICKO2_SCALE * new_mu), 1)
    new_rd = round(min(350.0, max(30.0, GLICKO2_SCALE * new_phi)), 2)
    return GlickoState(rating=new_rating, rd=new_rd, volatility=round(new_sigma, 6))


def ensure_user_ratings(db: Session, user_id: str) -> dict[str, Rating]:
    existing = {r.category: r for r in db.query(Rating).filter(Rating.user_id == user_id).all()}
    now_iso = datetime.now(timezone.utc).isoformat()
    for cat in CATEGORIES:
        if cat not in existing:
            r = Rating(
                user_id=user_id,
                category=cat,
                rating=1200.0,
                rd=350.0,
                volatility=0.06,
                peak_rating=1200.0,
                rating_history_json=json.dumps([{"at": now_iso, "rating": 1200.0}]),
            )
            db.add(r)
            existing[cat] = r
    db.flush()
    return existing


def append_rating_history(rating_row: Rating, new_rating: float) -> None:
    try:
        hist = json.loads(rating_row.rating_history_json or "[]")
        if not isinstance(hist, list):
            hist = []
    except Exception:
        hist = []
    hist.append({"at": datetime.now(timezone.utc).isoformat(), "rating": round(new_rating, 1)})
    rating_row.rating_history_json = json.dumps(hist[-60:])


def evaluate_and_unlock_achievements(db: Session, user_id: str) -> list[str]:
    """Checks player milestones and unlocks earned achievements + notifications."""
    unlocked_ids = {
        ua.achievement_id
        for ua in db.query(UserAchievement).filter(UserAchievement.user_id == user_id).all()
    }
    all_ach = db.query(Achievement).all()
    if not all_ach:
        return []
    profile = db.query(Profile).filter(Profile.user_id == user_id).first()
    ratings = {r.category: r for r in db.query(Rating).filter(Rating.user_id == user_id).all()}
    max_live_rating = max(
        (r.rating for cat, r in ratings.items() if cat in ("bullet", "blitz", "rapid", "classical")),
        default=1200.0,
    )
    puzzle_wins = ratings["puzzle"].wins if "puzzle" in ratings else 0

    newly_unlocked: list[str] = []
    for ach in all_ach:
        if ach.id in unlocked_ids:
            continue
        earned = False
        if ach.code == "FIRST_VICTORY" and profile and profile.wins >= 1:
            earned = True
        elif ach.code == "TEN_GAMES" and profile and profile.total_games >= 10:
            earned = True
        elif ach.code == "RATING_1400" and max_live_rating >= 1400:
            earned = True
        elif ach.code == "RATING_1800" and max_live_rating >= 1800:
            earned = True
        elif ach.code == "PUZZLE_SOLVER_5" and puzzle_wins >= 5:
            earned = True
        elif ach.code == "STREAK_3" and profile and profile.streak_days >= 3:
            earned = True

        if earned:
            db.add(UserAchievement(user_id=user_id, achievement_id=ach.id))
            db.add(
                Notification(
                    user_id=user_id,
                    type="ACHIEVEMENT",
                    title=f"Achievement Unlocked: {ach.name}",
                    body=f"{ach.description} (+{ach.xp_points} XP)",
                    action_url="/dashboard",
                )
            )
            newly_unlocked.append(ach.code)
    return newly_unlocked
