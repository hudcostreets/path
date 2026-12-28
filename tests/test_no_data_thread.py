from collections.abc import Sequence

from thrds import Image, Message

from path_data.cli.report import (
    NO_DATA_LOG_MAX,
    _NO_DATA_OP_RE,
    _no_data_line,
    _no_data_thread,
)

SUMMARY = "PATH Nov '26, B&T Sep '26"
RUN = 'https://github.com/hudcostreets/path/actions/runs/1'
LINE = _no_data_line('Dec 17, 5:41 AM', RUN)


def msg(content: str, editable: bool = True) -> Message:
    return Message(id='', content=content, editable=editable)


def test_line():
    assert LINE == f"[Dec 17, 5:41 AM]({RUN}) · No new data"
    assert _no_data_line('Dec 17, 5:41 AM', None) == "Dec 17, 5:41 AM · No new data"


def test_new_thread():
    assert _no_data_thread(None, SUMMARY, LINE, 'Dec 17, 5:41 AM') == [
        "Latest: PATH Nov '26, B&T Sep '26. Polled 1x, last Dec 17, 5:41 AM 🧵",
        LINE,
    ]


def test_appends_to_log_reply():
    """The newest reply is this app's log: the line is appended to it (an edit), and
    the OP's count and "last" are bumped. `thrds` reads messages back as Markdown:
    `[text](url)` links, `&`, 🧵."""
    existing = [
        msg("Latest: PATH Nov '26, B&T Sep '26. Polled 2x, last Dec 16, 5:40 AM 🧵"),
        msg(f"[Dec 15, 5:39 AM]({RUN}) · No new data\n[Dec 16, 5:40 AM]({RUN}) · No new data"),
    ]
    assert _no_data_thread(existing, SUMMARY, LINE, 'Dec 17, 5:41 AM') == [
        "Latest: PATH Nov '26, B&T Sep '26. Polled 3x, last Dec 17, 5:41 AM 🧵",
        f"[Dec 15, 5:39 AM]({RUN}) · No new data\n[Dec 16, 5:40 AM]({RUN}) · No new data\n{LINE}",
    ]


def test_legacy_thread():
    """Threads from before the log reply: an OP without "last", and one reply per
    run, each ending with the summary. The newest of those becomes the log."""
    existing = [
        msg("Latest: PATH Nov '26, B&T Sep '26. Polled 2x 🧵"),
        msg(f"[Dec 15, 11:41 PM]({RUN}) · No new data (PATH Nov '26, B&T Sep '26)"),
        msg(f"[Dec 16, 2:50 PM]({RUN}) · No new data (PATH Nov '26, B&T Sep '26)"),
    ]
    assert _no_data_thread(existing, SUMMARY, LINE, 'Dec 17, 5:41 AM') == [
        "Latest: PATH Nov '26, B&T Sep '26. Polled 3x, last Dec 17, 5:41 AM 🧵",
        f"[Dec 15, 11:41 PM]({RUN}) · No new data (PATH Nov '26, B&T Sep '26)",
        f"[Dec 16, 2:50 PM]({RUN}) · No new data (PATH Nov '26, B&T Sep '26)\n{LINE}",
    ]


def test_human_reply_starts_new_log():
    """Someone else replied last: the log continues below their reply, in a new
    reply. `thrds` leaves non-editable messages out of the desired state."""
    log = f"[Dec 16, 5:40 AM]({RUN}) · No new data"
    existing = [
        msg("Latest: PATH Nov '26, B&T Sep '26. Polled 1x, last Dec 16, 5:40 AM 🧵"),
        msg(log),
        msg("any idea when Dec data lands?", editable=False),
    ]
    assert _no_data_thread(existing, SUMMARY, LINE, 'Dec 17, 5:41 AM') == [
        "Latest: PATH Nov '26, B&T Sep '26. Polled 2x, last Dec 17, 5:41 AM 🧵",
        log,
        LINE,
    ]


def test_full_log_starts_new_reply():
    full = '\n'.join([LINE] * (NO_DATA_LOG_MAX // (len(LINE) + 1)))
    assert len(full) + 1 + len(LINE) > NO_DATA_LOG_MAX
    existing = [
        msg("Latest: PATH Nov '26, B&T Sep '26. Polled 30x, last Dec 16, 5:40 AM 🧵"),
        msg(full),
    ]
    assert _no_data_thread(existing, SUMMARY, LINE, 'Dec 17, 5:41 AM') == [
        "Latest: PATH Nov '26, B&T Sep '26. Polled 31x, last Dec 17, 5:41 AM 🧵",
        full,
        LINE,
    ]


def test_op_re():
    """Both OP forms match, so a deploy mid-thread keeps extending the same thread."""
    assert [
        m[1] if (m := _NO_DATA_OP_RE.match(text)) else None
        for text in [
            "Latest: PATH Nov '26, B&amp;T Sep '26. Polled 2x :thread:",
            "Latest: PATH Nov '26, B&amp;T Sep '26. Polled 12x, last Dec 16, 2:50 PM :thread:",
            "Latest: PATH Nov '26, B&T Sep '26. Polled 3x, last Dec 17, 5:41 AM 🧵",
            "*New data:* PATH Nov '26 — published and deployed",
        ]
    ] == ['2', '12', '3', None]


class FakeThread:
    """`thrds` `ThreadClient` over an in-memory thread, recording mutations."""

    def __init__(self, messages: list[Message]):
        self.messages = messages
        self.calls = []

    def list_messages(self, thread_id: str) -> list[Message]:
        return self.messages

    def edit(self, message_id: str, content: str, *, images: Sequence[Image] = ()) -> Message:
        self.calls.append(('edit', message_id, content))
        return Message(id=message_id, content=content)

    def post(
        self,
        content: str,
        thread_id: str | None = None,
        *,
        username: str | None = None,
        icon_url: str | None = None,
        icon_emoji: str | None = None,
        images: Sequence[Image] = (),
        broadcast: bool = False,
    ) -> Message:
        self.calls.append(('post', thread_id, content))
        return Message(id='new', content=content)

    def delete(self, message_id: str) -> None:
        self.calls.append(('delete', message_id))


def test_sync_edits_only():
    """Through `thrds.sync`: a quiet run is two edits (OP + log reply), no posts, and
    a human's reply is never touched."""
    from thrds import SyncOptions, Thread, sync
    op = "Latest: PATH Nov '26, B&T Sep '26. Polled 2x, last Dec 16, 5:40 AM 🧵"
    log = f"[Dec 16, 5:40 AM]({RUN}) · No new data"
    existing = [
        Message(id='1', content=op),
        Message(id='2', content="looks like PATH is late this month", editable=False),
        Message(id='3', content=log),
    ]
    client = FakeThread(existing)
    desired = _no_data_thread(existing, SUMMARY, LINE, 'Dec 17, 5:41 AM')
    sync(client=client, desired=Thread(messages=desired), thread_id='1', options=SyncOptions(pace=0))
    assert client.calls == [
        ('edit', '1', "Latest: PATH Nov '26, B&T Sep '26. Polled 3x, last Dec 17, 5:41 AM 🧵"),
        ('edit', '3', f"{log}\n{LINE}"),
    ]
