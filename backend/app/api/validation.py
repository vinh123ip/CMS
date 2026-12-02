from flask import current_app, request
from jsonschema import Draft202012Validator, FormatChecker

from ..errors import Problem


def validators(contract):
    return {
        name: Draft202012Validator(
            {
                "$ref": f"#/components/schemas/{name}",
                "components": contract["components"],
            },
            format_checker=FormatChecker(),
        )
        for name in contract["components"]["schemas"]
    }


def body(schema):
    data = request.get_json()
    issue = next(current_app.extensions["validators"][schema].iter_errors(data), None)
    if issue:
        field = ".".join(str(part) for part in issue.path) or "body"
        raise Problem(
            422,
            "invalid_request",
            f"Dữ liệu không hợp lệ tại {field} ({issue.validator}).",
        )
    return data
