#!/usr/bin/env python3
"""Builds the iPhone Shortcut that sends the company calendar to Mothership (擴充分頁 › 公司行事曆).

    python3 scripts/make_shortcut.py            # writes public/company-calendar.shortcut (unsigned)

The Supabase address and public anon key come from .env.production, so the file works with this site.
The person's connection code is not in the file: Shortcuts asks for it when the shortcut is added
(an import question), so one file serves everyone.

iPhones only install signed shortcut files. Sign it once on a Mac (signed in to iCloud):

    shortcuts sign --mode anyone --input company-calendar.shortcut --output 公司行事曆.shortcut

What it does, with no filter to set up: takes the next 300 events from every calendar on the phone
("Get Upcoming Events"), turns each into {title, start, end, allDay, location, calendar} and posts the
lines to company_calendar_push(). The server keeps only the calendars the person ticked in Mothership
(supabase/company-calendar.sql); for the others it only learns the calendar's name.
"""
import plistlib
import re
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OBJ = '￼'  # where a variable sits inside a text field


def env(name: str) -> str:
    text = (ROOT / '.env.production').read_text(encoding='utf-8')
    m = re.search(rf'^{name}=(.*)$', text, re.M)
    if not m or not m.group(1).strip():
        sys.exit(f'{name} is missing from .env.production')
    return m.group(1).strip()


def text(s: str) -> dict:
    return {'Value': {'string': s}, 'WFSerializationType': 'WFTextTokenString'}


def var_text(attachment: dict) -> dict:
    """A text field that holds just one variable."""
    return {'Value': {'string': OBJ, 'attachmentsByRange': {'{0, 1}': attachment}}, 'WFSerializationType': 'WFTextTokenString'}


def repeat_item(prop: str | None = None) -> dict:
    a = {'Type': 'Variable', 'VariableName': 'Repeat Item'}
    if prop:
        a['Aggrandizements'] = [{'Type': 'WFPropertyVariableAggrandizement', 'PropertyName': prop}]
    return a


def output(uid: str, name: str) -> dict:
    return {'Type': 'ActionOutput', 'OutputUUID': uid, 'OutputName': name}


def attachment(a: dict) -> dict:
    return {'Value': a, 'WFSerializationType': 'WFTextTokenAttachment'}


def dict_items(pairs: list[tuple[str, dict]]) -> dict:
    return {
        'Value': {'WFDictionaryFieldValueItems': [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v} for k, v in pairs]},
        'WFSerializationType': 'WFDictionaryFieldValue',
    }


def action(ident: str, **params) -> dict:
    return {'WFWorkflowActionIdentifier': ident, 'WFWorkflowActionParameters': params}


def build() -> dict:
    base = env('VITE_SUPABASE_URL').rstrip('/')
    anon = env('VITE_SUPABASE_ANON_KEY')
    ids = {k: str(uuid.uuid4()).upper() for k in ('code', 'events', 'start', 'end', 'dict', 'lines')}
    group = str(uuid.uuid4()).upper()
    actions = [
        # 0: the person's connection code, asked for when the shortcut is added.
        action('is.workflow.actions.gettext', UUID=ids['code'], WFTextActionText=text('')),
        # 1: upcoming events from every calendar (no filter to set up).
        action('is.workflow.actions.getupcomingevents', UUID=ids['events'], WFGetUpcomingItemCount=300),
        # 2–6: one line of JSON per event.
        action('is.workflow.actions.repeat.each', GroupingIdentifier=group, WFControlFlowMode=0,
               WFInput=attachment(output(ids['events'], '即將發生的行程'))),
        action('is.workflow.actions.format.date', UUID=ids['start'], WFDateFormatStyle='ISO 8601', WFISO8601IncludeTime=True,
               WFDate=var_text(repeat_item('Start Date'))),
        action('is.workflow.actions.format.date', UUID=ids['end'], WFDateFormatStyle='ISO 8601', WFISO8601IncludeTime=True,
               WFDate=var_text(repeat_item('End Date'))),
        action('is.workflow.actions.dictionary', UUID=ids['dict'], WFItems=dict_items([
            ('title', var_text(repeat_item('Title'))),
            ('start', var_text(output(ids['start'], '已格式化的日期'))),
            ('end', var_text(output(ids['end'], '已格式化的日期'))),
            ('allDay', var_text(repeat_item('Is All Day'))),
            ('location', var_text(repeat_item('Location'))),
            ('calendar', var_text(repeat_item('Calendar'))),
        ])),
        action('is.workflow.actions.repeat.each', GroupingIdentifier=group, WFControlFlowMode=2, UUID=ids['lines']),
        # 7: post them. The dictionaries become one JSON object per line; the server reads either form.
        action('is.workflow.actions.downloadurl',
               WFURL=text(f'{base}/rest/v1/rpc/company_calendar_push'),
               WFHTTPMethod='POST',
               ShowHeaders=True,
               WFHTTPHeaders=dict_items([('apikey', text(anon)), ('Authorization', text(f'Bearer {anon}'))]),
               WFHTTPBodyType='JSON',
               WFJSONValues=dict_items([
                   ('p_key', var_text(output(ids['code'], '文字'))),
                   ('p_events', var_text(output(ids['lines'], '重複結果'))),
               ])),
    ]
    return {
        'WFWorkflowActions': actions,
        'WFWorkflowClientVersion': '2605.0.5',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowHasOutputFallback': False,
        'WFWorkflowHasShortcutInputVariables': False,
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4282601983, 'WFWorkflowIconGlyphNumber': 59511},
        'WFWorkflowImportQuestions': [{
            'ActionIndex': 0,
            'Category': 'Parameter',
            'ParameterKey': 'WFTextActionText',
            'Text': '貼上 Mothership 的連接碼（設定 › 擴充分頁 › 公司行事曆）',
            'DefaultValue': '',
        }],
        'WFWorkflowInputContentItemClasses': [],
        'WFWorkflowOutputContentItemClasses': [],
        'WFWorkflowTypes': [],
        'WFQuickActionSurfaces': [],
    }


if __name__ == '__main__':
    out = ROOT / 'public' / 'company-calendar.shortcut'
    out.write_bytes(plistlib.dumps(build(), fmt=plistlib.FMT_BINARY))
    print(f'wrote {out}')
