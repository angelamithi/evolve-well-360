"""Admin commands, run on the server:

  docker compose exec api python -m app.manage create-staff --email dr@clinic.co.ke --name "Dr. A. Mwangi" --role doctor
  (roles: doctor, psychologist, nutritionist, fitness, admin)
  docker compose exec api python -m app.manage set-plan --email member@example.com --plan plus
  docker compose exec api python -m app.manage deactivate --email someone@example.com
  docker compose exec api python -m app.manage audit --email member@example.com
"""
import argparse
import getpass
import sys

from sqlalchemy import select

from . import models as m
from .db import Base, SessionLocal, engine
from .security import hash_password, now


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m app.manage")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("create-staff", help="Create or update a doctor / psychologist / nutritionist / fitness coach / admin account")
    s.add_argument("--email", required=True)
    s.add_argument("--name", required=True)
    s.add_argument("--role", choices=["doctor", "psychologist", "nutritionist", "fitness", "admin"], required=True)
    s.add_argument("--password", help="Leave out to be asked (safer)")
    p = sub.add_parser("set-plan", help="Change a member's plan after payment")
    p.add_argument("--email", required=True)
    p.add_argument("--plan", choices=["essential", "plus", "premier"], required=True)
    d = sub.add_parser("deactivate", help="Block an account from signing in")
    d.add_argument("--email", required=True)
    a = sub.add_parser("audit", help="Show who opened or changed a member's record")
    a.add_argument("--email", required=True)
    args = ap.parse_args(argv)

    Base.metadata.create_all(engine)
    db = SessionLocal()
    user = db.scalar(select(m.User).where(m.User.email == args.email.lower()))
    if args.cmd == "create-staff":
        pw = args.password or getpass.getpass("Password (8+ characters): ")
        if len(pw) < 8:
            sys.exit("Password too short")
        if user and db.get(m.Profile, user.id):
            sys.exit("That email belongs to a member. Use a different email for staff.")
        user = user or m.User(email=args.email.lower(), created_at=now())
        user.password_hash, user.role, user.name, user.active = hash_password(pw), args.role, args.name, True
        db.add(user)
        db.commit()
        print(f"{args.role} account ready: {user.email}")
        return
    if not user:
        sys.exit("No account with that email")
    if args.cmd == "set-plan":
        prof = db.get(m.Profile, user.id)
        if not prof:
            sys.exit("That account has no member profile")
        prof.plan = args.plan
        db.commit()
        print(f"{user.email} is now on {args.plan}")
    elif args.cmd == "deactivate":
        user.active = False
        db.query(m.Session).filter(m.Session.user_id == user.id).delete()
        db.commit()
        print(f"{user.email} deactivated")
    elif args.cmd == "audit":
        for r in db.scalars(select(m.Audit).where(m.Audit.member_id == user.id).order_by(m.Audit.at)).all():
            who = db.get(m.User, r.actor_id)
            print(r.at.isoformat(timespec="minutes"), who.email if who else r.actor_id, r.action)


if __name__ == "__main__":
    main()
