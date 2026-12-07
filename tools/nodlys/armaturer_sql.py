#!/usr/bin/env python3
"""Lager SQL-verdiene for armaturregisteret (migrasjon 32) fra armaturer.json.
Bruk: python3 tools/nodlys/armaturer_sql.py > /tmp/verdier.sql"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, 'armaturer.json'), encoding='utf-8'))
MAIN = {'produsent', 'merke', 'modell', 'variant', 'artnr', 'beskrivelse', 'lystype', 'batteri'}

def lit(v):
    if v is None or v == '':
        return 'null'
    return "'" + str(v).replace("'", "''") + "'"

def arr(v):
    return "'{" + ','.join('"' + x.replace('"', '\\"').replace("'", "''") + '"' for x in (v or [])) + "}'::text[]"

def js(v):
    return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'::jsonb"

rows = []
for a in data['armaturer']:
    artnr = a.get('artnr')
    if artnr and a['produsent'] == 'Autronica' and artnr.startswith('116-'):
        artnr = artnr[4:]
    extra = {k: v for k, v in a.items() if k not in MAIN}
    rows.append('      (' + ', '.join([lit(a['produsent']), lit(a.get('merke')), lit(a['modell']), lit(a.get('variant')), lit(artnr),
                                       lit(a.get('beskrivelse')), arr(a.get('lystype')), js(a.get('batteri') or {}), js(extra)]) + ')')
sys.stdout.write(',\n'.join(rows) + '\n')
