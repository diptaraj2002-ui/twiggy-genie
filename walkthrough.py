"""Use Python as a client of the real Twiggy app. No third-party packages needed."""
import json
import sys
from urllib.request import Request, urlopen

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4317"
sys.stdout.reconfigure(encoding="utf-8")


def api(path, data=None, token=None):
    """A dictionary becomes a JSON POST. No data means a GET."""
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    body = json.dumps(data).encode() if data is not None else None
    request = Request(BASE + "/api/" + path, body, headers)
    with urlopen(request, timeout=10) as response:
        return json.load(response)


def ask(message):
    """Read the same reply and tool names as the web chat."""
    reply = api("chat", {"text": message}, token)
    print("\nYou:", message)
    for tool in reply["trace"]:
        print("  Tool:", tool["name"])
    print("Genie:", reply["message"])
    return reply["kind"]


def check_bag(expected_quantity):
    state = api("state", token=token)
    items = state["cart"]["items"]
    assert len(items) == 1
    dish = items[0]
    assert dish["veg_type"] == "veg"
    assert "peanut" not in dish["allergens"]
    assert dish["quantity"] == expected_quantity
    total = dish["price"] * dish["quantity"]
    assert total == state["cart"]["total"]
    assert len(state["orders"]) == 0
    print("  Verified:", expected_quantity, "x", dish["price"], "=", total, "INR, no orders yet")


# Start with the user's goal, as you would in a product case study.
profile = {"city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "budget": 300}
token = api("eval/token", profile)["token"]

# 1. An ambiguous request should produce a question.
result = ask("Something nice")
assert result == "clarify"

# 2. A specific request should produce a preview, never an immediate order.
result = ask("Order something spicy under 300 in 30 minutes")
assert result == "preview"
check_bag(1)

# 3. Editing the quantity changes the total. This example crosses the budget.
result = ask("Make it two")
assert result == "preview"
check_bag(2)
result = ask("yes")
assert result == "extra"
check_bag(2)

# 4. Only the second approval creates an order.
result = ask("yes")
assert result == "ordered"
state = api("state", token=token)
assert len(state["orders"]) == 1
assert state["cart"]["items"] == []
print("\nPassed. One simulated order, empty bag, no payment.")
