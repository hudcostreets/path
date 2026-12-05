from path_data.cli.slack import latest_bot_message


class FakeClient:
    """Stands in for `thrds.SlackClient`: fixed `auth.test` IDs + channel history."""
    channel = 'C123'
    bot_ids = ('U_PATH', 'B_PATH')

    def __init__(self, messages: list[dict]):
        self.messages = messages
        self.requests = []

    def _request(self, endpoint: str, data: dict | None = None, method: str = 'POST') -> dict:
        self.requests.append((endpoint, data, method))
        return {'ok': True, 'messages': self.messages}


def test_latest_bot_message_skips_other_bots():
    """Messages from another bot (e.g. one that previously posted under the
    same `username` override) aren't ours to edit, so they're skipped."""
    messages = [
        {'ts': '3', 'bot_id': 'B_OTHER', 'username': 'PATH Data', 'text': 'Latest: … Polled 12x'},
        {'ts': '2', 'bot_id': 'B_PATH', 'username': 'PATH Data', 'text': 'Latest: … Polled 3x'},
        {'ts': '1', 'bot_id': 'B_PATH', 'username': 'PATH Data', 'text': 'older'},
    ]
    client = FakeClient(messages)
    assert latest_bot_message(client) == messages[1]
    assert client.requests == [('conversations.history', {'channel': 'C123', 'limit': 20}, 'GET')]


def test_latest_bot_message_none():
    client = FakeClient([{'ts': '1', 'bot_id': 'B_OTHER', 'text': 'x'}])
    assert latest_bot_message(client) is None
