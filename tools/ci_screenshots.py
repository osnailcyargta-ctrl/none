#!/usr/bin/env python3
"""Regenerates docs/screenshots/*.jpg on CI with headless chromium.
Runs the real game: 8 evolutions across the 4 biomes."""
import subprocess, time, os, signal, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'screenshots')
os.makedirs(OUT, exist_ok=True)
PORT = 8123

def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name + '.jpg'), type='jpeg', quality=80)
    print('shot', name, flush=True)

def run():
    server = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                              cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    errors = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(args=['--enable-unsafe-swiftshader'])
            pg = b.new_page(viewport={'width': 1100, 'height': 620})
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.goto(f'http://127.0.0.1:{PORT}/index.html')
            pg.wait_for_timeout(2200)
            shot(pg, '01_menu_main')
            pg.click('#btnHowPlay'); pg.wait_for_timeout(500); shot(pg, '02_how_it_works')
            pg.click('#btnHowBack'); pg.wait_for_timeout(300)
            pg.click('#btnSettingsMain'); pg.wait_for_timeout(500); shot(pg, '03_settings_menu')
            pg.click('#btnSettingsClose'); pg.wait_for_timeout(300)
            pg.click('#btnPlay'); pg.wait_for_timeout(700); shot(pg, '04_biome_select')

            # creature lab
            pg.goto(f'http://127.0.0.1:{PORT}/tools/creature_lab.html')
            pg.wait_for_timeout(2500)
            shot(pg, 'creature_lab')

            def pick_and_start(keys):
                pg.evaluate("document.querySelectorAll('.biome-card.chosen').forEach(c => c.click())")
                pg.wait_for_timeout(200)
                for k in keys:
                    pg.click(f".biome-card[data-biome='{k}']")
                    pg.wait_for_timeout(220)
                pg.click('#btnBiomeStart')
                pg.wait_for_function("LS.game.state === 'playing'", timeout=30000)

            def play(biome, evos, tag, migrate_after=True):
                pg.wait_for_timeout(1400)
                shot(pg, f'10_gameplay_{biome}_early')
                pg.evaluate('LS.ui.glideToStop(9)')  # 500x
                pg.wait_for_timeout(500)
                for e in range(evos):
                    pg.wait_for_function("LS.game.state === 'evolving'", timeout=120000)
                    pg.wait_for_timeout(3100)
                    shot(pg, f'20_evo{e+1}_{biome}')
                    pg.click('#evoContinue')
                    pg.wait_for_timeout(800)
                    if e == 0:
                        shot(pg, f'21_after_evo1_{biome}')
                if migrate_after:
                    pg.evaluate('LS.ui.glideToStop(0)')
                    pg.wait_for_timeout(400)
                    pg.evaluate('LS.game.migrate()')

            pg.goto(f'http://127.0.0.1:{PORT}/index.html')
            pg.wait_for_timeout(1800)
            pg.click('#btnPlay'); pg.wait_for_timeout(500)
            pick_and_start(['forest', 'desert', 'tundra'])
            play('forest', 3, '')
            play('desert', 1, '')
            pg.evaluate('LS.game.migrate()')  # desert was played; head to tundra
            play('tundra', 1, '')
            pg.evaluate('LS.game.quitToMenu()')
            pg.wait_for_timeout(800)
            pg.click('#btnPlay'); pg.wait_for_timeout(500)
            pick_and_start(['nuclear', 'forest', 'desert'])
            play('nuclear', 3, '', migrate_after=False)

            # demos in the last world
            pg.evaluate('LS.game.setSpeed(0.1); LS.ui.updateSpeedLabel(0.1)')
            pg.evaluate('LS.game.zoomBy(0.45)'); pg.wait_for_timeout(900)
            shot(pg, '30_zoom_out_nuclear')
            pg.evaluate('LS.game.zoomBy(2.4)'); pg.wait_for_timeout(900)
            shot(pg, '31_zoom_in_nuclear')
            for lvl in ['low', 'ultra']:
                pg.evaluate(f"LS.game.setShader('{lvl}')")
                pg.wait_for_timeout(900)
                shot(pg, f'40_shader_{lvl}')
            pg.evaluate("LS.game.setShader('ultra')")
            pg.evaluate("LS.game.setGraphics('holy')")
            pg.wait_for_timeout(1100)
            shot(pg, '41_gfx_holy')
            b.close()
    finally:
        server.send_signal(signal.SIGTERM)

    if errors:
        print('PAGE ERRORS (non-fatal):', errors, file=sys.stderr)
    print('done')

if __name__ == '__main__':
    run()
