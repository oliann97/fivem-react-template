fx_version 'cerulean'
game 'gta5'

name 'lanport_hud'
author '岚港 RP'
description '岚港 RP HUD (ox_core + ox_inventory + tgiann-voice)'
version '1.1.0'

node_version '22'

ui_page 'web/build/index.html'

files {
	'web/build/index.html',
	'web/build/assets/*.js',
	'web/build/assets/*.css'
}

client_scripts {
	'dist/client.js'
}

server_scripts {
	'dist/server.js'
}

dependencies {
	'ox_lib',
	'oxmysql',
	'ox_core',
	'ox_inventory'
}
