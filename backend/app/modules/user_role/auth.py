from functools import wraps

from flask import current_app, g, request
from itsdangerous import BadSignature, URLSafeTimedSerializer
from sqlalchemy import text
from werkzeug.security import check_password_hash

from ...errors import Problem

TOKEN_TTL = 8 * 3600


def signer():
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="cms-api-v1")


def login(conn, username, password):
    user = (
        conn.execute(
            text("SELECT * FROM users WHERE username=:name"), {"name": username}
        )
        .mappings()
        .first()
    )
    if user is None or not check_password_hash(user["password_hash"], password):
        raise Problem(401, "invalid_credentials", "Sai tên đăng nhập hoặc mật khẩu.")
    return {
        "access_token": signer().dumps(user["id"]),
        "token_type": "Bearer",
        "expires_in": TOKEN_TTL,
        "role": user["role"],
        "branch_id": user["branch_id"],
    }


def require_role(*roles):
    def decorator(view):
        @wraps(view)
        def authorized(*args, **kwargs):
            auth = request.authorization
            if auth is None or auth.type.lower() != "bearer" or not auth.token:
                raise Problem(401, "unauthenticated", "Cần Bearer token.")
            try:
                uid = signer().loads(auth.token, max_age=TOKEN_TTL)
            except BadSignature:
                raise Problem(
                    401, "unauthenticated", "Token hết hạn hoặc không hợp lệ."
                ) from None
            with current_app.extensions["database"].connect() as conn:
                user = (
                    conn.execute(
                        text("SELECT id,branch_id,role FROM users WHERE id=:uid"),
                        {"uid": uid},
                    )
                    .mappings()
                    .first()
                )
            if user is None:
                raise Problem(401, "unauthenticated", "Tài khoản không tồn tại.")
            if roles and user["role"] not in roles:
                raise Problem(403, "forbidden", "Tài khoản không có quyền thực hiện.")
            g.user = user
            return view(*args, **kwargs)

        return authorized

    return decorator
