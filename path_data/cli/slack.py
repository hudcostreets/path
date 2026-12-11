from json import dumps, loads
from urllib.request import Request, urlopen

from click import argument, option
from thrds import SlackClient, Thread
from utz import err

from path_data.cli.base import path_data

BOT_USERNAME = 'PATH Data'
SITE_URL = 'https://pa.hccs.dev'

# Per-message avatars: the app's own icon (`icon.png`) with a status badge
NEW_DATA_ICON = f'{SITE_URL}/slack/new-data.png'
FAILED_ICON = f'{SITE_URL}/slack/failed.png'


def get_client(token: str, channel: str) -> SlackClient:
    """Client for "no new data" threads, which use the app's own name and icon."""
    return SlackClient(token=token, channel=channel)


def post_message(
    text: str,
    channel: str,
    token: str,
    username: str | None = None,
    icon_url: str | None = None,
    thread_ts: str | None = None,
    blocks: list | None = None,
):
    """Post a message to Slack via the Bot API. Pass `thread_ts` to reply
    in an existing thread (use the `ts` of the parent message). Pass `blocks`
    to render Block Kit rich content — `text` then acts as the notification
    fallback but is not displayed."""
    payload = dict(channel=channel, text=text)
    if blocks:
        payload['blocks'] = blocks
    if username:
        payload['username'] = username
    if icon_url:
        payload['icon_url'] = icon_url
    if thread_ts:
        payload['thread_ts'] = thread_ts

    data = dumps(payload).encode()
    req = Request(
        'https://slack.com/api/chat.postMessage',
        data=data,
        headers={
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json',
        },
    )
    with urlopen(req) as resp:
        body = resp.read().decode()

    result = loads(body)
    if not result.get('ok'):
        raise RuntimeError(f"Slack API error: {result.get('error', body)}")
    return result


def latest_bot_message(
    client: SlackClient,
    limit: int = 20,
) -> dict | None:
    """Return the most recent top-level message posted by `client`'s own bot.

    Matches on `bot_id` (from `auth.test`), not the `username` override: other
    bots' messages (e.g. ones posted under the same name with an earlier
    token) can't be edited or extended with this token."""
    _, bot_id = client.bot_ids
    result = client._request("conversations.history", {
        "channel": client.channel,
        "limit": limit,
    }, method="GET")
    for msg in result.get('messages', []):
        if msg.get('bot_id') == bot_id:
            return msg
    return None


@path_data.command('slack')
@option('-c', '--channel', envvar='SLACK_CHANNEL_ID', required=True, help='Slack channel ID')
@option('-i', '--icon-url', help="Avatar image URL (default: the app's icon)")
@option('-t', '--token', envvar='SLACK_BOT_TOKEN', required=True, help='Slack bot token')
@option('-u', '--username', default='PATH Data', help='Bot display name')
@argument('message')
def slack(channel: str, icon_url: str | None, token: str, username: str, message: str):
    """Post a notification to Slack."""
    result = post_message(
        text=message,
        channel=channel,
        token=token,
        username=username,
        icon_url=icon_url,
    )
    err(f"Posted to #{channel}: ts={result.get('ts')}")


def deploy_message(
    status: str,
    summary: str,
    data_run_url: str | None,
    deploy_run_url: str | None,
    site_path: str,
) -> tuple[str, str]:
    """Return `(text, icon_url)` announcing new data once its deploy has finished."""
    data_link = f'<{data_run_url}|View data run>' if data_run_url else None
    deploy_link = f'<{deploy_run_url}|View deploy run>' if deploy_run_url else None
    if status == 'success':
        links = [data_link, deploy_link, f'<{SITE_URL}{site_path}|View site>']
        text = f":white_check_mark: *New data:* {summary} — published and deployed"
        icon_url = NEW_DATA_ICON
    else:
        links = [deploy_link, data_link]
        text = f":rotating_light: *Deploy failed:* {summary} is published, but not live"
        icon_url = FAILED_ICON
    return text + '\n' + ' · '.join(link for link in links if link), icon_url

