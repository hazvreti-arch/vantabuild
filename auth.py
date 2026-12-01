"""Anonymous browser identities used by the public VANTA app.

There are deliberately no register/login functions in this module.
Each browser session receives its own guest row because tasks are owned
by users.id in the existing database schema.
"""

import hashlib
import secrets
import time

from .database import connect


def create_guest():
    """Create an isolated guest identity without granting admin privileges."""
    username = f"guest_{secrets.token_hex(16)}"
    random_credential = secrets.token_urlsafe(48)
    credential_hash = hashlib.sha256(random_credential.encode("utf-8")).hexdigest()

    with connect() as db:
        cur = db.execute(
            """INSERT INTO users(username,password_hash,created,role,active)
               VALUES(?,?,?,'guest',1)""",
            (username, credential_hash, int(time.time())),
        )
        guest_id = cur.lastrowid

    return {"id": guest_id, "username": "Misafir", "role": "guest", "active": 1}
