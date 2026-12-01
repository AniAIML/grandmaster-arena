from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from typing import Any
from sqlalchemy.orm import Session

from app.models import Game, Notification, Tournament, TournamentPlayer


def _past_opponents(pairings_history: list[dict[str, Any]]) -> set[tuple[str, str]]:
    seen: set[tuple[str, str]] = set()
    for rnd in pairings_history:
        for m in rnd.get("matches", []):
            w, b = m.get("white_user_id"), m.get("black_user_id")
            if w and b:
                seen.add((w, b))
                seen.add((b, w))
    return seen


def recompute_standings(db: Session, tournament: Tournament) -> list[TournamentPlayer]:
    players = db.query(TournamentPlayer).filter(TournamentPlayer.tournament_id == tournament.id).all()
    by_user = {p.user_id: p for p in players}
    for p in players:
        p.score = 0.0
        p.wins = 0
        p.draws = 0
        p.losses = 0
        p.buchholz = 0.0

    history: list[dict[str, Any]] = json.loads(tournament.pairings_json or "[]")
    opponents_map: dict[str, list[str]] = {p.user_id: [] for p in players}

    for rnd in history:
        for m in rnd.get("matches", []):
            gid = m.get("game_id")
            w_id = m.get("white_user_id")
            b_id = m.get("black_user_id")
            if m.get("is_bye") and w_id in by_user:
                by_user[w_id].score += 1.0
                by_user[w_id].wins += 1
                m["result"] = "1-0 (BYE)"
                continue
            if not gid or w_id not in by_user or b_id not in by_user:
                continue
            opponents_map[w_id].append(b_id)
            opponents_map[b_id].append(w_id)
            game = db.query(Game).filter(Game.id == gid).first()
            if not game or game.status != "COMPLETED":
                continue
            m["result"] = game.result
            if game.result == "1-0":
                by_user[w_id].score += 1.0
                by_user[w_id].wins += 1
                by_user[b_id].losses += 1
                if tournament.format == "KNOCKOUT":
                    by_user[b_id].eliminated = True
            elif game.result == "0-1":
                by_user[b_id].score += 1.0
                by_user[b_id].wins += 1
                by_user[w_id].losses += 1
                if tournament.format == "KNOCKOUT":
                    by_user[w_id].eliminated = True
            elif game.result == "1/2-1/2":
                if tournament.format == "KNOCKOUT":
                    # Tiebreak in knockout: higher seed advances
                    if by_user[w_id].seed_rating >= by_user[b_id].seed_rating:
                        by_user[w_id].score += 1.0
                        by_user[b_id].eliminated = True
                    else:
                        by_user[b_id].score += 1.0
                        by_user[w_id].eliminated = True
                else:
                    by_user[w_id].score += 0.5
                    by_user[b_id].score += 0.5
                    by_user[w_id].draws += 1
                    by_user[b_id].draws += 1

    for uid, opp_ids in opponents_map.items():
        by_user[uid].buchholz = round(sum(by_user[oid].score for oid in opp_ids if oid in by_user), 2)

    ranked = sorted(
        players,
        key=lambda x: (not x.eliminated if tournament.format == "KNOCKOUT" else True, x.score, x.buchholz, x.seed_rating),
        reverse=True,
    )
    for idx, p in enumerate(ranked, start=1):
        p.final_rank = idx

    tournament.pairings_json = json.dumps(history)
    db.flush()
    return ranked


def generate_next_round(db: Session, tournament: Tournament) -> dict[str, Any]:
    ranked = recompute_standings(db, tournament)
    history: list[dict[str, Any]] = json.loads(tournament.pairings_json or "[]")

    if history:
        last_matches = history[-1].get("matches", [])
        for m in last_matches:
            if m.get("is_bye"):
                continue
            g = db.query(Game).filter(Game.id == m.get("game_id")).first()
            if g and g.status not in ("COMPLETED", "ABORTED"):
                raise ValueError("Cannot advance round while active games in the current round are unfinished.")

    if tournament.format == "KNOCKOUT":
        contenders = [p for p in ranked if not p.eliminated]
        if len(contenders) <= 1:
            tournament.status = "COMPLETED"
            tournament.ended_at = datetime.now(timezone.utc)
            db.flush()
            return {"completed": True, "winner_user_id": contenders[0].user_id if contenders else None}
    else:
        if tournament.current_round >= tournament.total_rounds:
            tournament.status = "COMPLETED"
            tournament.ended_at = datetime.now(timezone.utc)
            db.flush()
            return {"completed": True, "winner_user_id": ranked[0].user_id if ranked else None}
        contenders = list(ranked)

    if len(contenders) < 2:
        raise ValueError("At least 2 registered players are required to pair a round.")

    next_rnd = tournament.current_round + 1
    if tournament.format == "KNOCKOUT" and tournament.current_round == 0:
        tournament.total_rounds = max(1, math.ceil(math.log2(len(contenders))))

    seen = _past_opponents(history)
    unpaired = list(contenders)
    matches: list[dict[str, Any]] = []

    # Odd player count receives 1-point Bye (lowest-ranked player who hasn't had a bye yet)
    if len(unpaired) % 2 == 1:
        bye_player = unpaired.pop(-1)
        bye_player.score += 1.0
        bye_player.wins += 1
        matches.append(
            {
                "board": len(matches) + 1,
                "white_user_id": bye_player.user_id,
                "white_username": bye_player.user.username if bye_player.user else bye_player.user_id,
                "black_user_id": None,
                "black_username": "BYE",
                "game_id": None,
                "is_bye": True,
                "result": "1-0 (BYE)",
            }
        )

    while len(unpaired) >= 2:
        p1 = unpaired.pop(0)
        partner_idx = 0
        if tournament.format == "SWISS":
            for idx, cand in enumerate(unpaired):
                if (p1.user_id, cand.user_id) not in seen:
                    partner_idx = idx
                    break
        else:
            # Knockout bracket: top seed vs bottom seed in current round
            partner_idx = len(unpaired) - 1

        p2 = unpaired.pop(partner_idx)
        white_p, black_p = (p1, p2) if (next_rnd % 2 == 1) else (p2, p1)

        now = datetime.now(timezone.utc)
        game = Game(
            mode="TOURNAMENT",
            category=tournament.category,
            time_control=tournament.time_control,
            initial_time_ms=tournament.initial_time_ms,
            increment_ms=tournament.increment_ms,
            rated=True,
            white_user_id=white_p.user_id,
            black_user_id=black_p.user_id,
            white_rating_before=white_p.seed_rating,
            black_rating_before=black_p.seed_rating,
            white_time_ms=tournament.initial_time_ms,
            black_time_ms=tournament.initial_time_ms,
            status="ACTIVE",
            started_at=now,
            last_move_at=now,
            tournament_id=tournament.id,
            tournament_round=next_rnd,
        )
        db.add(game)
        db.flush()

        for participant, opp in ((white_p, black_p), (black_p, white_p)):
            db.add(
                Notification(
                    user_id=participant.user_id,
                    type="TOURNAMENT",
                    title=f"{tournament.name} — Round {next_rnd} Paired",
                    body=f"Your match vs {opp.user.username if opp.user else 'Opponent'} is live!",
                    action_url=f"/play/{game.id}",
                )
            )

        matches.append(
            {
                "board": len(matches) + 1,
                "white_user_id": white_p.user_id,
                "white_username": white_p.user.username if white_p.user else white_p.user_id,
                "black_user_id": black_p.user_id,
                "black_username": black_p.user.username if black_p.user else black_p.user_id,
                "game_id": game.id,
                "is_bye": False,
                "result": "*",
            }
        )

    round_entry = {"round": next_rnd, "started_at": datetime.now(timezone.utc).isoformat(), "matches": matches}
    history.append(round_entry)
    tournament.current_round = next_rnd
    tournament.status = "ACTIVE"
    tournament.pairings_json = json.dumps(history)
    db.flush()
    return round_entry
