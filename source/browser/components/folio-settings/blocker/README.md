# Folio blocker data

`ublock-scriptlets.json`: uBlock Origin 1.76.6's scriptlets (MAIN and ISOLATED world, all run in the page world as Brave does; helpers incl. classes) (js/resources/scriptlets.js in the uBlock
xpi Folio ships), converted to adblock-rust's Resource JSON by `convert-ublock-scriptlets.mjs`. uBlock Origin is
GPLv3 (https://github.com/gorhill/uBlock); this file is uBlock's code carried as data for Folio's native filter
engine, the way Brave ships them. Folio no longer ships the uBlock xpi (2026-11-27); regenerate from a uBlock xpi you download:

    unzip uBlock0@raymondhill.net.xpi 'js/*' -d ub && echo '{"type":"module"}' > ub/js/package.json
    node convert-ublock-scriptlets.mjs ub/js/resources ublock-scriptlets.json [existing.json to merge into]
