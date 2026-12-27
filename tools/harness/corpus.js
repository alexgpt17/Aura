#!/usr/bin/env node
// Live corpus (Session 17; 330 sites since the Session 21 sweep): public sites by category, each driven
// through the states users reach (load, scroll, search + 3 letters, the
// first select / combobox / date field, the ☰ menu, the first accordion or
// carousel, any popup that shows on its own), with every detector run in
// every state. Phone-shaped: iPhone 15 Pro, dark scheme, P3, Safari's
// computed style emulated, Aura's content-blocker lists emulated (block
// rules aborted, hiding rules injected). View only: nothing is submitted,
// no site popup is accepted or dismissed, no sign-in.
//
//   node corpus.js --run none,s16=<Resources dir>:dark,new=<dir>:dark,new:light
//                  [--sites id,id] [--cats games,news] [--workers 3] [--out dir]
//   node corpus.js --table <out dir>      the triage table of a run
//
// Session 21: every run also records performance per site and mode (Aura's
// time and longest task at load; a 2 s scroll and a fast flick with frame
// time and Aura's tasks; the detectors again after the flick), written as a
// second table. AURA_SWEEP=1 limits the steps to the sweep's view-only
// scope: the search field and the ☰ menu, no select fields or accordions,
// and no Escape key (it could dismiss a site popup).
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');
const { seeThroughLayers } = require('./seethrough.js');
const { siteColorFills } = require('./sitecolor.js');
const { stateFailures } = require('./states.js');
const { controlShapes, compareShapes } = require('./shape.js');

const HERE = __dirname;
const REPO = path.resolve(HERE, '../..');
const RES = path.join(REPO, 'ios/TintExtension Extension/Resources');

// search / select / menu / more: optional selectors; generic ones are tried
// after them. A site that walls a headless browser is noted, not fought.
const CORPUS = [
    // News
    { id: 'nytimes', cat: 'news', url: 'https://www.nytimes.com/' },
    { id: 'bbc', cat: 'news', url: 'https://www.bbc.com/news' },
    { id: 'guardian', cat: 'news', url: 'https://www.theguardian.com/us' },
    { id: 'cnn', cat: 'news', url: 'https://www.cnn.com/' },
    { id: 'apnews', cat: 'news', url: 'https://apnews.com/' },
    { id: 'npr', cat: 'news', url: 'https://www.npr.org/' },
    { id: 'nbcnews', cat: 'news', url: 'https://www.nbcnews.com/' },
    { id: 'aljazeera', cat: 'news', url: 'https://www.aljazeera.com/' },
    { id: 'washpost', cat: 'news', url: 'https://www.washingtonpost.com/' },
    // Shopping
    { id: 'amazon', cat: 'shopping', url: 'https://www.amazon.com/', search: ['#nav-search-keywords', 'input[name="k"]'] },
    { id: 'target', cat: 'shopping', url: 'https://www.target.com/' },
    { id: 'bestbuy', cat: 'shopping', url: 'https://www.bestbuy.com/' },
    { id: 'ebay', cat: 'shopping', url: 'https://www.ebay.com/' },
    { id: 'etsy', cat: 'shopping', url: 'https://www.etsy.com/' },
    { id: 'ikea', cat: 'shopping', url: 'https://www.ikea.com/us/en/' },
    { id: 'homedepot', cat: 'shopping', url: 'https://www.homedepot.com/' },
    { id: 'costco', cat: 'shopping', url: 'https://www.costco.com/' },
    { id: 'zara', cat: 'shopping', url: 'https://www.zara.com/us/' },
    { id: 'walmart', cat: 'shopping', url: 'https://www.walmart.com/' },
    // Search
    { id: 'bing', cat: 'search', url: 'https://www.bing.com/search?q=weather+tomorrow' },
    { id: 'duckduckgo', cat: 'search', url: 'https://duckduckgo.com/?q=weather+tomorrow' },
    { id: 'yahoo', cat: 'search', url: 'https://search.yahoo.com/search?p=weather+tomorrow' },
    { id: 'ecosia', cat: 'search', url: 'https://www.ecosia.org/search?q=weather+tomorrow' },
    // Social
    { id: 'reddit', cat: 'social', url: 'https://www.reddit.com/r/iphone/' },
    { id: 'tumblr', cat: 'social', url: 'https://www.tumblr.com/explore/trending' },
    { id: 'mastodon', cat: 'social', url: 'https://mastodon.social/explore' },
    { id: 'bluesky', cat: 'social', url: 'https://bsky.app/' },
    { id: 'quora', cat: 'social', url: 'https://www.quora.com/' },
    // Video
    { id: 'youtube', cat: 'video', url: 'https://m.youtube.com/' },
    { id: 'vimeo', cat: 'video', url: 'https://vimeo.com/watch' },
    { id: 'twitch', cat: 'video', url: 'https://m.twitch.tv/' },
    { id: 'dailymotion', cat: 'video', url: 'https://www.dailymotion.com/us' },
    // Games and puzzles
    { id: 'wordle', cat: 'games', url: 'https://www.nytimes.com/games/wordle/index.html' },
    { id: 'connections', cat: 'games', url: 'https://www.nytimes.com/games/connections' },
    { id: 'spellingbee', cat: 'games', url: 'https://www.nytimes.com/puzzles/spelling-bee' },
    { id: 'minicrossword', cat: 'games', url: 'https://www.nytimes.com/crosswords/game/mini' },
    { id: 'lichess', cat: 'games', url: 'https://lichess.org/' },
    { id: 'chesscom', cat: 'games', url: 'https://www.chess.com/play/computer' },
    { id: 'sudoku', cat: 'games', url: 'https://sudoku.com/' },
    { id: 'play2048', cat: 'games', url: 'https://play2048.co/' },
    { id: 'worldle', cat: 'games', url: 'https://worldle.teuteuf.fr/' },
    // Education
    { id: 'rmp', cat: 'education', url: 'https://www.ratemyprofessors.com/', search: ['input[placeholder="Your school"]'] },
    { id: 'ucdavis', cat: 'education', url: 'https://www.ucdavis.edu/' },
    { id: 'mit', cat: 'education', url: 'https://www.mit.edu/' },
    { id: 'harvard', cat: 'education', url: 'https://www.harvard.edu/' },
    { id: 'canvaslogin', cat: 'education', url: 'https://canvas.instructure.com/login/canvas' },
    { id: 'khan', cat: 'education', url: 'https://www.khanacademy.org/' },
    { id: 'coursera', cat: 'education', url: 'https://www.coursera.org/' },
    { id: 'quizlet', cat: 'education', url: 'https://quizlet.com/' },
    { id: 'duolingo', cat: 'education', url: 'https://www.duolingo.com/' },
    // Government
    { id: 'usagov', cat: 'government', url: 'https://www.usa.gov/' },
    { id: 'irs', cat: 'government', url: 'https://www.irs.gov/' },
    { id: 'ssa', cat: 'government', url: 'https://www.ssa.gov/' },
    { id: 'cadmv', cat: 'government', url: 'https://www.dmv.ca.gov/portal/' },
    { id: 'cdc', cat: 'government', url: 'https://www.cdc.gov/' },
    { id: 'weathergov', cat: 'government', url: 'https://www.weather.gov/' },
    { id: 'govuk', cat: 'government', url: 'https://www.gov.uk/' },
    // Banking and insurance (landing pages only)
    { id: 'chase', cat: 'banking', url: 'https://www.chase.com/' },
    { id: 'bofa', cat: 'banking', url: 'https://www.bankofamerica.com/' },
    { id: 'wellsfargo', cat: 'banking', url: 'https://www.wellsfargo.com/' },
    { id: 'capitalone', cat: 'banking', url: 'https://www.capitalone.com/' },
    { id: 'geico', cat: 'banking', url: 'https://www.geico.com/' },
    { id: 'progressive', cat: 'banking', url: 'https://www.progressive.com/' },
    { id: 'statefarm', cat: 'banking', url: 'https://www.statefarm.com/' },
    { id: 'paypal', cat: 'banking', url: 'https://www.paypal.com/us/home' },
    // Travel
    { id: 'airbnb', cat: 'travel', url: 'https://www.airbnb.com/' },
    { id: 'booking', cat: 'travel', url: 'https://www.booking.com/' },
    { id: 'expedia', cat: 'travel', url: 'https://www.expedia.com/' },
    { id: 'kayak', cat: 'travel', url: 'https://www.kayak.com/' },
    { id: 'delta', cat: 'travel', url: 'https://www.delta.com/' },
    { id: 'southwest', cat: 'travel', url: 'https://www.southwest.com/' },
    { id: 'tripadvisor', cat: 'travel', url: 'https://www.tripadvisor.com/' },
    // Food and recipes
    { id: 'allrecipes', cat: 'food', url: 'https://www.allrecipes.com/' },
    { id: 'seriouseats', cat: 'food', url: 'https://www.seriouseats.com/' },
    { id: 'foodnetwork', cat: 'food', url: 'https://www.foodnetwork.com/' },
    { id: 'doordash', cat: 'food', url: 'https://www.doordash.com/' },
    { id: 'ubereats', cat: 'food', url: 'https://www.ubereats.com/' },
    { id: 'yelp', cat: 'food', url: 'https://www.yelp.com/' },
    { id: 'starbucks', cat: 'food', url: 'https://www.starbucks.com/menu' },
    // Docs and wikis
    { id: 'wikipedia', cat: 'docs', url: 'https://en.m.wikipedia.org/wiki/Moon' },
    { id: 'mdn', cat: 'docs', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/color' },
    { id: 'pythondocs', cat: 'docs', url: 'https://docs.python.org/3/library/functions.html' },
    { id: 'github', cat: 'docs', url: 'https://github.com/microsoft/vscode' },
    { id: 'stackoverflow', cat: 'docs', url: 'https://stackoverflow.com/questions' },
    { id: 'fandom', cat: 'docs', url: 'https://minecraft.fandom.com/wiki/Minecraft_Wiki' },
    { id: 'wikihow', cat: 'docs', url: 'https://www.wikihow.com/Main-Page' },
    { id: 'britannica', cat: 'docs', url: 'https://www.britannica.com/' },
    // Forums
    { id: 'hackernews', cat: 'forums', url: 'https://news.ycombinator.com/' },
    { id: 'superuser', cat: 'forums', url: 'https://superuser.com/questions' },
    { id: 'discourse', cat: 'forums', url: 'https://meta.discourse.org/' },
    { id: 'gamefaqs', cat: 'forums', url: 'https://gamefaqs.gamespot.com/' },
    { id: 'lemmy', cat: 'forums', url: 'https://lemmy.world/' },
    // Web apps with a public demo
    { id: 'excalidraw', cat: 'apps', url: 'https://excalidraw.com/' },
    { id: 'codepen', cat: 'apps', url: 'https://codepen.io/trending' },
    { id: 'todomvc', cat: 'apps', url: 'https://todomvc.com/examples/react/dist/' },
    { id: 'fullcalendar', cat: 'apps', url: 'https://fullcalendar.io/demos' },
    { id: 'reactselect', cat: 'apps', url: 'https://react-select.com/home' },
    { id: 'muiautocomplete', cat: 'apps', url: 'https://mui.com/material-ui/react-autocomplete/' },
    { id: 'shadcn', cat: 'apps', url: 'https://ui.shadcn.com/' },
    { id: 'flatpickr', cat: 'apps', url: 'https://flatpickr.js.org/examples/' },
    // Heavy cookie / consent flows
    { id: 'theverge', cat: 'consent', url: 'https://www.theverge.com/' },
    { id: 'cnet', cat: 'consent', url: 'https://www.cnet.com/' },
    { id: 'weathercom', cat: 'consent', url: 'https://weather.com/' },
    { id: 'buzzfeed', cat: 'consent', url: 'https://www.buzzfeed.com/' },
    { id: 'dailymail', cat: 'consent', url: 'https://www.dailymail.co.uk/home/index.html' },
    { id: 'spiegel', cat: 'consent', url: 'https://www.spiegel.de/' },
    { id: 'lemonde', cat: 'consent', url: 'https://www.lemonde.fr/' },
    { id: 'independent', cat: 'consent', url: 'https://www.independent.co.uk/' },
    { id: 'elpais', cat: 'consent', url: 'https://elpais.com/' },

    // Session 21 sweep: ~190 more sites a typical phone user visits.
    // Search and AI chat
    { id: 'googlesearch', cat: 'search', url: 'https://www.google.com/search?q=weather+tomorrow' },
    { id: 'brave', cat: 'search', url: 'https://search.brave.com/search?q=weather+tomorrow' },
    { id: 'startpage', cat: 'search', url: 'https://www.startpage.com/do/search?q=weather+tomorrow' },
    { id: 'aolsearch', cat: 'search', url: 'https://search.aol.com/aol/search?q=weather+tomorrow' },
    { id: 'perplexity', cat: 'search', url: 'https://www.perplexity.ai/' },
    { id: 'chatgpt', cat: 'search', url: 'https://chatgpt.com/' },
    { id: 'gemini', cat: 'search', url: 'https://gemini.google.com/' },
    { id: 'copilot', cat: 'search', url: 'https://copilot.microsoft.com/' },
    // Social
    { id: 'xcom', cat: 'social', url: 'https://x.com/explore' },
    { id: 'instagram', cat: 'social', url: 'https://www.instagram.com/' },
    { id: 'facebook', cat: 'social', url: 'https://m.facebook.com/' },
    { id: 'linkedin', cat: 'social', url: 'https://www.linkedin.com/' },
    { id: 'pinterest', cat: 'social', url: 'https://www.pinterest.com/ideas/' },
    { id: 'threads', cat: 'social', url: 'https://www.threads.net/' },
    { id: 'tiktok', cat: 'social', url: 'https://www.tiktok.com/explore' },
    { id: 'snapchat', cat: 'social', url: 'https://www.snapchat.com/' },
    { id: 'discord', cat: 'social', url: 'https://discord.com/' },
    { id: 'nextdoor', cat: 'social', url: 'https://nextdoor.com/' },
    { id: 'whatsapp', cat: 'social', url: 'https://www.whatsapp.com/' },
    { id: 'telegram', cat: 'social', url: 'https://telegram.org/' },
    // Video, music and streaming
    { id: 'netflix', cat: 'streaming', url: 'https://www.netflix.com/' },
    { id: 'hulu', cat: 'streaming', url: 'https://www.hulu.com/welcome' },
    { id: 'disneyplus', cat: 'streaming', url: 'https://www.disneyplus.com/' },
    { id: 'max', cat: 'streaming', url: 'https://www.max.com/' },
    { id: 'primevideo', cat: 'streaming', url: 'https://www.primevideo.com/' },
    { id: 'peacock', cat: 'streaming', url: 'https://www.peacocktv.com/' },
    { id: 'paramountplus', cat: 'streaming', url: 'https://www.paramountplus.com/' },
    { id: 'crunchyroll', cat: 'streaming', url: 'https://www.crunchyroll.com/' },
    { id: 'tubi', cat: 'streaming', url: 'https://tubitv.com/' },
    { id: 'plutotv', cat: 'streaming', url: 'https://pluto.tv/' },
    { id: 'spotify', cat: 'streaming', url: 'https://open.spotify.com/' },
    { id: 'soundcloud', cat: 'streaming', url: 'https://soundcloud.com/discover' },
    { id: 'pandora', cat: 'streaming', url: 'https://www.pandora.com/' },
    { id: 'applemusic', cat: 'streaming', url: 'https://music.apple.com/us/browse' },
    // Session 22: the Dec 17 phone cases (SM-1, SEE-1).
    { id: 'applemusic-new', cat: 'streaming', url: 'https://music.apple.com/us/new' },
    { id: 'amc-showtimes', cat: 'streaming', url: 'https://www.amctheatres.com/movie-theatres/san-diego/amc-la-jolla-12/showtimes' },
    { id: 'nextchessmove', cat: 'games', url: 'https://nextchessmove.com/' },
    { id: 'imdb', cat: 'streaming', url: 'https://m.imdb.com/' },
    { id: 'rottentomatoes', cat: 'streaming', url: 'https://www.rottentomatoes.com/' },
    // News
    { id: 'foxnews', cat: 'news', url: 'https://www.foxnews.com/' },
    { id: 'usatoday', cat: 'news', url: 'https://www.usatoday.com/' },
    { id: 'wsj', cat: 'news', url: 'https://www.wsj.com/' },
    { id: 'reuters', cat: 'news', url: 'https://www.reuters.com/' },
    { id: 'bloomberg', cat: 'news', url: 'https://www.bloomberg.com/' },
    { id: 'cnbc', cat: 'news', url: 'https://www.cnbc.com/' },
    { id: 'abcnews', cat: 'news', url: 'https://abcnews.go.com/' },
    { id: 'cbsnews', cat: 'news', url: 'https://www.cbsnews.com/' },
    { id: 'latimes', cat: 'news', url: 'https://www.latimes.com/' },
    { id: 'nypost', cat: 'news', url: 'https://nypost.com/' },
    { id: 'axios', cat: 'news', url: 'https://www.axios.com/' },
    { id: 'politico', cat: 'news', url: 'https://www.politico.com/' },
    { id: 'theatlantic', cat: 'news', url: 'https://www.theatlantic.com/' },
    { id: 'time', cat: 'news', url: 'https://time.com/' },
    { id: 'huffpost', cat: 'news', url: 'https://www.huffpost.com/' },
    { id: 'vox', cat: 'news', url: 'https://www.vox.com/' },
    { id: 'forbes', cat: 'news', url: 'https://www.forbes.com/' },
    { id: 'businessinsider', cat: 'news', url: 'https://www.businessinsider.com/' },
    { id: 'googlenews', cat: 'news', url: 'https://news.google.com/' },
    { id: 'yahoonews', cat: 'news', url: 'https://www.yahoo.com/news/' },
    { id: 'msn', cat: 'news', url: 'https://www.msn.com/en-us' },
    { id: 'fox5sandiego', cat: 'news', url: 'https://fox5sandiego.com/' },
    { id: 'sfchronicle', cat: 'news', url: 'https://www.sfchronicle.com/' },
    // Sports
    { id: 'espn', cat: 'sports', url: 'https://www.espn.com/' },
    { id: 'si', cat: 'sports', url: 'https://www.si.com/' },
    { id: 'bleacherreport', cat: 'sports', url: 'https://bleacherreport.com/' },
    { id: 'nba', cat: 'sports', url: 'https://www.nba.com/' },
    { id: 'nfl', cat: 'sports', url: 'https://www.nfl.com/' },
    { id: 'mlb', cat: 'sports', url: 'https://www.mlb.com/' },
    { id: 'nhl', cat: 'sports', url: 'https://www.nhl.com/' },
    { id: 'cbssports', cat: 'sports', url: 'https://www.cbssports.com/' },
    { id: 'foxsports', cat: 'sports', url: 'https://www.foxsports.com/' },
    { id: 'yahoosports', cat: 'sports', url: 'https://sports.yahoo.com/' },
    { id: 'goal', cat: 'sports', url: 'https://www.goal.com/en-us' },
    // Weather
    { id: 'accuweather', cat: 'weather', url: 'https://www.accuweather.com/' },
    { id: 'wunderground', cat: 'weather', url: 'https://www.wunderground.com/' },
    { id: 'weatherbug', cat: 'weather', url: 'https://www.weatherbug.com/' },
    { id: 'windy', cat: 'weather', url: 'https://www.windy.com/' },
    { id: 'metoffice', cat: 'weather', url: 'https://www.metoffice.gov.uk/' },
    // Maps and travel
    { id: 'googlemaps', cat: 'travel', url: 'https://www.google.com/maps' },
    { id: 'applemaps', cat: 'travel', url: 'https://maps.apple.com/' },
    { id: 'openstreetmap', cat: 'travel', url: 'https://www.openstreetmap.org/' },
    { id: 'mapquest', cat: 'travel', url: 'https://www.mapquest.com/' },
    { id: 'united', cat: 'travel', url: 'https://www.united.com/' },
    { id: 'aa', cat: 'travel', url: 'https://www.aa.com/' },
    { id: 'hotels', cat: 'travel', url: 'https://www.hotels.com/' },
    { id: 'vrbo', cat: 'travel', url: 'https://www.vrbo.com/' },
    { id: 'priceline', cat: 'travel', url: 'https://www.priceline.com/' },
    { id: 'uber', cat: 'travel', url: 'https://www.uber.com/' },
    { id: 'lyft', cat: 'travel', url: 'https://www.lyft.com/' },
    { id: 'amtrak', cat: 'travel', url: 'https://www.amtrak.com/' },
    { id: 'marriott', cat: 'travel', url: 'https://www.marriott.com/' },
    { id: 'hilton', cat: 'travel', url: 'https://www.hilton.com/' },
    // Shopping and grocery
    { id: 'kroger', cat: 'shopping', url: 'https://www.kroger.com/' },
    { id: 'safeway', cat: 'shopping', url: 'https://www.safeway.com/' },
    { id: 'instacart', cat: 'shopping', url: 'https://www.instacart.com/' },
    { id: 'traderjoes', cat: 'shopping', url: 'https://www.traderjoes.com/' },
    { id: 'aldi', cat: 'shopping', url: 'https://www.aldi.us/' },
    { id: 'publix', cat: 'shopping', url: 'https://www.publix.com/' },
    { id: 'cvs', cat: 'shopping', url: 'https://www.cvs.com/' },
    { id: 'walgreens', cat: 'shopping', url: 'https://www.walgreens.com/' },
    { id: 'lowes', cat: 'shopping', url: 'https://www.lowes.com/' },
    { id: 'macys', cat: 'shopping', url: 'https://www.macys.com/' },
    { id: 'nordstrom', cat: 'shopping', url: 'https://www.nordstrom.com/' },
    { id: 'kohls', cat: 'shopping', url: 'https://www.kohls.com/' },
    { id: 'wayfair', cat: 'shopping', url: 'https://www.wayfair.com/' },
    { id: 'shein', cat: 'shopping', url: 'https://us.shein.com/' },
    { id: 'temu', cat: 'shopping', url: 'https://www.temu.com/' },
    { id: 'aliexpress', cat: 'shopping', url: 'https://www.aliexpress.us/' },
    { id: 'nike', cat: 'shopping', url: 'https://www.nike.com/' },
    { id: 'adidas', cat: 'shopping', url: 'https://www.adidas.com/us' },
    { id: 'apple', cat: 'shopping', url: 'https://www.apple.com/' },
    { id: 'samsung', cat: 'shopping', url: 'https://www.samsung.com/us/' },
    { id: 'sephora', cat: 'shopping', url: 'https://www.sephora.com/' },
    { id: 'ulta', cat: 'shopping', url: 'https://www.ulta.com/' },
    { id: 'chewy', cat: 'shopping', url: 'https://www.chewy.com/' },
    { id: 'gap', cat: 'shopping', url: 'https://www.gap.com/' },
    { id: 'uniqlo', cat: 'shopping', url: 'https://www.uniqlo.com/us/en/' },
    { id: 'hm', cat: 'shopping', url: 'https://www2.hm.com/en_us/index.html' },
    { id: 'newegg', cat: 'shopping', url: 'https://www.newegg.com/' },
    { id: 'craigslist', cat: 'shopping', url: 'https://sfbay.craigslist.org/' },
    { id: 'offerup', cat: 'shopping', url: 'https://offerup.com/' },
    { id: 'depop', cat: 'shopping', url: 'https://www.depop.com/' },
    { id: 'ralphlauren', cat: 'shopping', url: 'https://www.ralphlauren.com/' },
    { id: 'bearbottom', cat: 'shopping', url: 'https://www.bearbottomclothing.com/' },
    { id: 'zillow', cat: 'shopping', url: 'https://www.zillow.com/' },
    { id: 'redfin', cat: 'shopping', url: 'https://www.redfin.com/' },
    // Reference and health
    { id: 'dictionary', cat: 'reference', url: 'https://www.dictionary.com/browse/serendipity' },
    { id: 'merriamwebster', cat: 'reference', url: 'https://www.merriam-webster.com/dictionary/serendipity' },
    { id: 'wolframalpha', cat: 'reference', url: 'https://www.wolframalpha.com/' },
    { id: 'archiveorg', cat: 'reference', url: 'https://archive.org/' },
    { id: 'pubmed', cat: 'reference', url: 'https://pubmed.ncbi.nlm.nih.gov/' },
    { id: 'webmd', cat: 'reference', url: 'https://www.webmd.com/' },
    { id: 'mayoclinic', cat: 'reference', url: 'https://www.mayoclinic.org/' },
    { id: 'healthline', cat: 'reference', url: 'https://www.healthline.com/' },
    { id: 'investopedia', cat: 'reference', url: 'https://www.investopedia.com/' },
    { id: 'genius', cat: 'reference', url: 'https://genius.com/' },
    { id: 'goodreads', cat: 'reference', url: 'https://www.goodreads.com/' },
    { id: 'wiktionary', cat: 'reference', url: 'https://en.m.wiktionary.org/wiki/serendipity' },
    { id: 'deepl', cat: 'reference', url: 'https://www.deepl.com/translator' },
    { id: 'wikipediaportal', cat: 'reference', url: 'https://www.wikipedia.org/' },
    // Recipes
    { id: 'bonappetit', cat: 'food', url: 'https://www.bonappetit.com/' },
    { id: 'epicurious', cat: 'food', url: 'https://www.epicurious.com/' },
    { id: 'nytcooking', cat: 'food', url: 'https://cooking.nytimes.com/' },
    { id: 'food52', cat: 'food', url: 'https://food52.com/' },
    { id: 'simplyrecipes', cat: 'food', url: 'https://www.simplyrecipes.com/' },
    { id: 'delish', cat: 'food', url: 'https://www.delish.com/' },
    { id: 'bbcgoodfood', cat: 'food', url: 'https://www.bbcgoodfood.com/' },
    { id: 'budgetbytes', cat: 'food', url: 'https://www.budgetbytes.com/' },
    { id: 'urbanplates', cat: 'food', url: 'https://urbanplates.com/' },
    { id: 'chipotle', cat: 'food', url: 'https://www.chipotle.com/' },
    { id: 'mcdonalds', cat: 'food', url: 'https://www.mcdonalds.com/us/en-us.html' },
    { id: 'grubhub', cat: 'food', url: 'https://www.grubhub.com/' },
    // Finance (landing pages, signed out)
    { id: 'fidelity', cat: 'banking', url: 'https://www.fidelity.com/' },
    { id: 'schwab', cat: 'banking', url: 'https://www.schwab.com/' },
    { id: 'vanguard', cat: 'banking', url: 'https://investor.vanguard.com/' },
    { id: 'robinhood', cat: 'banking', url: 'https://robinhood.com/us/en/' },
    { id: 'coinbase', cat: 'banking', url: 'https://www.coinbase.com/' },
    { id: 'venmo', cat: 'banking', url: 'https://venmo.com/' },
    { id: 'citi', cat: 'banking', url: 'https://www.citi.com/' },
    { id: 'usbank', cat: 'banking', url: 'https://www.usbank.com/' },
    { id: 'discover', cat: 'banking', url: 'https://www.discover.com/' },
    { id: 'amex', cat: 'banking', url: 'https://www.americanexpress.com/' },
    { id: 'ally', cat: 'banking', url: 'https://www.ally.com/' },
    { id: 'sofi', cat: 'banking', url: 'https://www.sofi.com/' },
    { id: 'yahoofinance', cat: 'banking', url: 'https://finance.yahoo.com/' },
    { id: 'marketwatch', cat: 'banking', url: 'https://www.marketwatch.com/' },
    { id: 'nerdwallet', cat: 'banking', url: 'https://www.nerdwallet.com/' },
    { id: 'creditkarma', cat: 'banking', url: 'https://www.creditkarma.com/' },
    { id: 'turbotax', cat: 'banking', url: 'https://turbotax.intuit.com/' },
    // Webmail landing pages (never signed in)
    { id: 'gmail', cat: 'mail', url: 'https://mail.google.com/' },
    { id: 'outlook', cat: 'mail', url: 'https://outlook.live.com/' },
    { id: 'yahoomail', cat: 'mail', url: 'https://mail.yahoo.com/' },
    { id: 'protonmail', cat: 'mail', url: 'https://proton.me/mail' },
    { id: 'icloudmail', cat: 'mail', url: 'https://www.icloud.com/mail' },
    // Docs and productivity
    { id: 'googledocs', cat: 'productivity', url: 'https://docs.google.com/' },
    { id: 'notion', cat: 'productivity', url: 'https://www.notion.so/' },
    { id: 'trello', cat: 'productivity', url: 'https://trello.com/' },
    { id: 'asana', cat: 'productivity', url: 'https://asana.com/' },
    { id: 'slack', cat: 'productivity', url: 'https://slack.com/' },
    { id: 'zoom', cat: 'productivity', url: 'https://www.zoom.com/' },
    { id: 'dropbox', cat: 'productivity', url: 'https://www.dropbox.com/' },
    { id: 'microsoft365', cat: 'productivity', url: 'https://www.microsoft365.com/' },
    { id: 'figma', cat: 'productivity', url: 'https://www.figma.com/' },
    { id: 'canva', cat: 'productivity', url: 'https://www.canva.com/' },
    { id: 'evernote', cat: 'productivity', url: 'https://evernote.com/' },
    { id: 'todoist', cat: 'productivity', url: 'https://www.todoist.com/' },
    { id: 'calendly', cat: 'productivity', url: 'https://calendly.com/' },
    // Forums and blogs
    { id: 'mathse', cat: 'forums', url: 'https://math.stackexchange.com/questions' },
    { id: 'xda', cat: 'forums', url: 'https://xdaforums.com/' },
    { id: 'macrumors', cat: 'forums', url: 'https://forums.macrumors.com/' },
    { id: 'steamcommunity', cat: 'forums', url: 'https://steamcommunity.com/' },
    { id: 'medium', cat: 'forums', url: 'https://medium.com/' },
    { id: 'substack', cat: 'forums', url: 'https://substack.com/' },
    { id: 'devto', cat: 'forums', url: 'https://dev.to/' },
    { id: 'producthunt', cat: 'forums', url: 'https://www.producthunt.com/' },
    { id: 'tomshardware', cat: 'forums', url: 'https://forums.tomshardware.com/' },
    // Government and education
    { id: 'nasa', cat: 'government', url: 'https://www.nasa.gov/' },
    { id: 'nih', cat: 'government', url: 'https://www.nih.gov/' },
    { id: 'studentaid', cat: 'government', url: 'https://studentaid.gov/' },
    { id: 'uscis', cat: 'government', url: 'https://www.uscis.gov/' },
    { id: 'medicare', cat: 'government', url: 'https://www.medicare.gov/' },
    { id: 'usps', cat: 'government', url: 'https://www.usps.com/' },
    { id: 'nps', cat: 'government', url: 'https://www.nps.gov/' },
    { id: 'census', cat: 'government', url: 'https://www.census.gov/' },
    { id: 'stanford', cat: 'education', url: 'https://www.stanford.edu/' },
    { id: 'berkeley', cat: 'education', url: 'https://www.berkeley.edu/' },
    { id: 'ucla', cat: 'education', url: 'https://www.ucla.edu/' },
    { id: 'edx', cat: 'education', url: 'https://www.edx.org/' },
    { id: 'chegg', cat: 'education', url: 'https://www.chegg.com/' },
    { id: 'collegeboard', cat: 'education', url: 'https://www.collegeboard.org/' },
    { id: 'ucdavisregistrar', cat: 'education', url: 'https://registrar.ucdavis.edu/' },
    { id: 'brilliant', cat: 'education', url: 'https://brilliant.org/' },
    // Games and game sites
    { id: 'strands', cat: 'games', url: 'https://www.nytimes.com/games/strands' },
    { id: 'poki', cat: 'games', url: 'https://poki.com/' },
    { id: 'coolmath', cat: 'games', url: 'https://www.coolmathgames.com/' },
    { id: 'crazygames', cat: 'games', url: 'https://www.crazygames.com/' },
    { id: 'globle', cat: 'games', url: 'https://globle-game.com/' },
    { id: 'steamstore', cat: 'games', url: 'https://store.steampowered.com/' },
    { id: 'ign', cat: 'games', url: 'https://www.ign.com/' },
    { id: 'polygon', cat: 'games', url: 'https://www.polygon.com/' },
    { id: 'playstation', cat: 'games', url: 'https://www.playstation.com/en-us/support/' },
    // TEST_SITES not covered above
    { id: 'solwestvillage', cat: 'testsites', url: 'https://www.solatwestvillage.com/' },
    { id: 'homebody', cat: 'testsites', url: 'https://landmark.homebody.com/' },
    { id: 'crowdict', cat: 'testsites', url: 'https://crowdict.com/' },
    // Session 23: forms reachable signed out and without a cart (fields
    // focused, never typed in except search boxes; nothing submitted),
    // and comment threads. `form: true`: no deep page, the page is the
    // target.
    { id: 'f-toast-home', cat: 'forms', form: true, url: 'https://order.burgerlounge.com/' },
    { id: 'f-toast-checkout', cat: 'forms', form: true, url: 'https://order.burgerlounge.com/checkout' },
    { id: 'f-toast-local', cat: 'forms', form: true, url: 'https://www.toasttab.com/local/' },
    { id: 'f-grubhub', cat: 'forms', form: true, url: 'https://www.grubhub.com/' },
    { id: 'f-order-online', cat: 'forms', form: true, url: 'https://order.online/' },
    { id: 'f-chownow', cat: 'forms', form: true, url: 'https://direct.chownow.com/' },
    { id: 'f-square-online', cat: 'forms', form: true, url: 'https://squareup.com/us/en/online-ordering' },
    { id: 'f-olo', cat: 'forms', form: true, url: 'https://www.olo.com/' },
    { id: 'f-opentable', cat: 'forms', form: true, url: 'https://www.opentable.com/' },
    { id: 'f-resy', cat: 'forms', form: true, url: 'https://resy.com/' },
    { id: 'f-github-login', cat: 'forms', form: true, url: 'https://github.com/login' },
    { id: 'f-github-signup', cat: 'forms', form: true, url: 'https://github.com/signup' },
    { id: 'f-ms-login', cat: 'forms', form: true, url: 'https://login.live.com/' },
    { id: 'f-linkedin-login', cat: 'forms', form: true, url: 'https://www.linkedin.com/login' },
    { id: 'f-netflix-login', cat: 'forms', form: true, url: 'https://www.netflix.com/login' },
    { id: 'f-dropbox-login', cat: 'forms', form: true, url: 'https://www.dropbox.com/login' },
    { id: 'f-discord-login', cat: 'forms', form: true, url: 'https://discord.com/login' },
    { id: 'f-pinterest-login', cat: 'forms', form: true, url: 'https://www.pinterest.com/login/' },
    { id: 'f-atlassian-login', cat: 'forms', form: true, url: 'https://id.atlassian.com/login' },
    { id: 'f-paypal-login', cat: 'forms', form: true, url: 'https://www.paypal.com/signin' },
    { id: 'f-wiki-login', cat: 'forms', form: true, url: 'https://en.m.wikipedia.org/wiki/Special:UserLogin' },
    { id: 'f-amazon-signin', cat: 'forms', form: true, url: 'https://www.amazon.com/gp/sign-in.html' },
    { id: 'f-instagram-login', cat: 'forms', form: true, url: 'https://www.instagram.com/accounts/login/' },
    { id: 'f-mozilla-news', cat: 'forms', form: true, url: 'https://www.mozilla.org/en-US/newsletter/' },
    { id: 'f-npr-news', cat: 'forms', form: true, url: 'https://www.npr.org/newsletters/' },
    { id: 'f-hubspot-contact', cat: 'forms', form: true, url: 'https://www.hubspot.com/contact-sales' },
    { id: 'f-typeform', cat: 'forms', form: true, url: 'https://www.typeform.com/templates/t/contact-form/' },
    { id: 'f-united', cat: 'forms', form: true, url: 'https://www.united.com/en/us' },
    { id: 'f-aa', cat: 'forms', form: true, url: 'https://www.aa.com/homePage.do' },
    { id: 'f-alaska', cat: 'forms', form: true, url: 'https://www.alaskaair.com/' },
    { id: 'f-jetblue', cat: 'forms', form: true, url: 'https://www.jetblue.com/' },
    { id: 'f-hotels', cat: 'forms', form: true, url: 'https://www.hotels.com/' },
    { id: 'f-marriott', cat: 'forms', form: true, url: 'https://www.marriott.com/default.mi' },
    { id: 'f-hilton', cat: 'forms', form: true, url: 'https://www.hilton.com/en/' },
    { id: 'f-hyatt', cat: 'forms', form: true, url: 'https://www.hyatt.com/' },
    { id: 'f-enterprise', cat: 'forms', form: true, url: 'https://www.enterprise.com/en/home.html' },
    { id: 'f-hertz', cat: 'forms', form: true, url: 'https://www.hertz.com/rentacar/reservation/' },
    { id: 'f-amtrak', cat: 'forms', form: true, url: 'https://www.amtrak.com/home' },
    { id: 'f-vrbo', cat: 'forms', form: true, url: 'https://www.vrbo.com/' },
    { id: 'f-redfin', cat: 'forms', form: true, url: 'https://www.redfin.com/' },
    { id: 'f-apartments', cat: 'forms', form: true, url: 'https://www.apartments.com/' },
    { id: 'f-starbucks-stores', cat: 'forms', form: true, url: 'https://www.starbucks.com/store-locator' },
    { id: 'f-mcd-locator', cat: 'forms', form: true, url: 'https://www.mcdonalds.com/us/en-us/restaurant-locator.html' },
    { id: 'f-walgreens-stores', cat: 'forms', form: true, url: 'https://www.walgreens.com/storelocator/find.jsp' },
    { id: 'f-cvs-stores', cat: 'forms', form: true, url: 'https://www.cvs.com/store-locator/landing' },
    { id: 'f-ikea-stores', cat: 'forms', form: true, url: 'https://www.ikea.com/us/en/stores/' },
    { id: 'f-usps-track', cat: 'forms', form: true, url: 'https://tools.usps.com/go/TrackConfirmAction_input' },
    { id: 'f-ups-track', cat: 'forms', form: true, url: 'https://www.ups.com/track?loc=en_US' },
    { id: 'f-etsy-cart', cat: 'forms', form: true, url: 'https://www.etsy.com/cart' },
    { id: 'f-target-cart', cat: 'forms', form: true, url: 'https://www.target.com/cart' },
    { id: 'f-bestbuy-cart', cat: 'forms', form: true, url: 'https://www.bestbuy.com/cart' },
    { id: 'f-amazon-cart', cat: 'forms', form: true, url: 'https://www.amazon.com/gp/cart/view.html' },
    { id: 'f-shopify-checkout', cat: 'forms', form: true, url: 'https://www.allbirds.com/cart' },
    // Comment threads (news and forums; Reddit loads in Playwright again).
    { id: 't-reddit-thread', cat: 'threads', form: true, url: 'https://www.reddit.com/r/DatingProfileHelp/comments/1yk9pzw/37f_profile_review/' },
    { id: 't-reddit-permalink', cat: 'threads', form: true, url: 'https://www.reddit.com/r/DatingProfileHelp/comments/1yk9pzw/comment/19u33xrh6c4hx/' },
    { id: 't-reddit-askreddit', cat: 'threads', url: 'https://www.reddit.com/r/AskReddit/' },
    { id: 't-reddit-iphone', cat: 'threads', url: 'https://www.reddit.com/r/iphone/top/' },
    { id: 't-lobsters', cat: 'threads', url: 'https://lobste.rs/' },
    { id: 't-slashdot', cat: 'threads', url: 'https://m.slashdot.org/' },
    { id: 't-metafilter', cat: 'threads', url: 'https://www.metafilter.com/' },
    { id: 't-tildes', cat: 'threads', url: 'https://tildes.net/' },
    { id: 't-dev-to', cat: 'threads', url: 'https://dev.to/' },
    { id: 't-guardian-comments', cat: 'threads', url: 'https://www.theguardian.com/commentisfree' },
];

const GENERIC = {
    search: ['input[type="search"]', 'input[name="q"]', 'input[aria-label*="earch" i]', 'input[placeholder*="earch" i]', '[role="searchbox"]', 'input[role="combobox"]'],
    searchOpen: ['button[aria-label*="earch" i]', 'a[aria-label*="earch" i]', '[data-testid*="search" i] button'],
    select: ['select', '[role="combobox"]:not(input[type="search"])', 'input[type="date"]', '[aria-haspopup="listbox"]', '[class*="datepicker" i] input', '[class*="select__control"]'],
    menu: ['button[aria-label*="menu" i]', 'button[aria-label*="navigation" i]', '[class*="hamburger" i]', 'button[class*="menu-toggle" i]', '[aria-controls*="menu" i]', '[aria-label*="Open menu" i]'],
    more: ['details > summary', 'button[aria-expanded="false"]:not([aria-label*="menu" i])', 'button[aria-label*="next" i]', '[class*="accordion" i] button'],
};

// ---- the content blocker, emulated ----------------------------------------

// Session 26: the content blocker is gone from the app; with no lists the
// emulation blocks and hides nothing (older engines' lists live in git).
function blockerRules() {
    const dir = path.join(REPO, 'ios/ContentBlockerExtension');
    if (!fs.existsSync(dir)) return { block: [], hide: [] };
    const block = [];
    const hide = [];
    for (const f of ['ads', 'trackers', 'annoyances']) {
        const rules = JSON.parse(fs.readFileSync(path.join(dir, `blocklist-${f}.json`), 'utf8'));
        for (const r of rules) {
            let re;
            try { re = new RegExp(r.trigger['url-filter']); } catch (e) { continue; }
            const t = { re, third: (r.trigger['load-type'] || []).includes('third-party'), ifDomain: r.trigger['if-domain'], unlessDomain: r.trigger['unless-domain'] };
            if (r.action.type === 'block') block.push(t);
            else if (r.action.type === 'css-display-none') hide.push(Object.assign(t, { selector: r.action.selector }));
        }
    }
    return { block, hide };
}
function domainMatch(host, list) {
    return (list || []).some(d => { const x = d.replace(/^\*/, ''); return host === x || host.endsWith('.' + x.replace(/^\./, '')) || host.endsWith(x); });
}
function ruleApplies(t, url, pageHost) {
    if (!t.re.test(url)) return false;
    if (t.ifDomain && !domainMatch(pageHost, t.ifDomain)) return false;
    if (t.unlessDomain && domainMatch(pageHost, t.unlessDomain)) return false;
    if (t.third) { try { if (new URL(url).hostname.endsWith(pageHost.replace(/^www\./, ''))) return false; } catch (e) {} }
    return true;
}

// ---- in-page detectors ----------------------------------------------------

// Meaning fills (WD-1's class): small boxes whose own fill, with Aura's
// sheets off, is colored or differs from a same-class peer in another
// state, and that show no such fill with Aura on.
function meaningLostInPage() {
    const vh = innerHeight, vw = innerWidth;
    const rgb = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const chroma = c => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    const sat = c => { const mx = Math.max(c.r, c.g, c.b) / 255, mn = Math.min(c.r, c.g, c.b) / 255, l = (mx + mn) / 2, d = mx - mn; return d ? d / (1 - Math.abs(2 * l - 1)) : 0; };
    const colored = c => c && c.a >= 0.5 && chroma(c) >= 20 && sat(c) >= 0.2;
    const STATE = /^(aria-(selected|checked|current|pressed|expanded|disabled)|data-[\w-]*(state|status|level|rank|selected|active|current|checked|variant|tone|kind|intent|color|type)|hidden)$/;
    const sig = el => (typeof el.className === 'string' ? el.className : '') + Array.from(el.attributes).filter(a => STATE.test(a.name)).map(a => a.name + '=' + a.value).join('|');
    const els = Array.from(document.querySelectorAll('div, li, td, th, a, span, section, article, figure, ul, ol, tr')).filter(el => {
        const w = el.offsetWidth, h = el.offsetHeight;
        if (!(w >= 4 && h >= 4) || Math.min(w, h) > 120 || w * h > 25000) return false;
        // A bar across the screen (a nav, a header shadow) isn't a meaning box.
        if (w >= vw * 0.85 && h > 12) return false;
        const r = el.getBoundingClientRect();
        return r.bottom > 0 && r.top < vh * 1.5 && r.right > 0 && r.left < vw;
    }).slice(0, 1500);
    const shown = els.map(el => rgb(getComputedStyle(el).backgroundColor));
    const sheets = Array.from(document.querySelectorAll('style[id^="aura"], style[data-aura], #aura-core-engine, #aura-pseudo-overrides')).map(s => s.sheet).filter(Boolean);
    const keep = Array.from(document.querySelectorAll('[data-aura-keep]'));
    // What each box sits on (the nearest ancestor with an opaque fill),
    // as authored and as shown (Session 18: a neutral fill is compared
    // with what it sat on, not with "transparent").
    const under = el => { for (let n = el.parentElement; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c && c.a >= 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
    const shownUnder = els.map(under);
    let authored, authoredUnder;
    try {
        sheets.forEach(s => { s.disabled = true; });
        authored = els.map(el => rgb(getComputedStyle(el).backgroundColor));
        authoredUnder = els.map(under);
    } finally {
        sheets.forEach(s => { s.disabled = false; });
    }
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const Lstar = c => { const y = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b); return y <= 216 / 24389 ? y * 24389 / 27 : 116 * Math.cbrt(y) - 16; };
    const near = (a, b) => !!a && !!b && Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= 3;
    const visible = (c, u) => !!c && c.a >= 0.5 && !near(c, u);
    const firstClass = el => (typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '') || '';
    const groups = new Map();
    els.forEach((el, i) => { const k = el.tagName + '.' + firstClass(el) + (firstClass(el) ? '' : '@' + (el.parentElement ? Array.from(el.parentElement.parentElement ? el.parentElement.parentElement.children : []).indexOf(el.parentElement) : 0)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
    const items = [];
    let checked = 0;
    els.forEach((el, i) => {
        const a = authored[i];
        if (!a || a.a < 0.5) return;
        const k = el.tagName + '.' + firstClass(el) + (firstClass(el) ? '' : '@' + (el.parentElement ? Array.from(el.parentElement.parentElement ? el.parentElement.parentElement.children : []).indexOf(el.parentElement) : 0));
        const peers = groups.get(k) || [];
        const key = c => c && c.a >= 0.5 ? c.r + ',' + c.g + ',' + c.b : 'none';
        const SC = /(^|[-_])(is|has)[-_]|active|selected|current|checked|disabled|--|__?(on|off)$/i;
        const base = e => (typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(t => t && !SC.test(t)).sort().join(' ') : '');
        const distinct = !!firstClass(el) && peers.some(j => j !== i && base(els[j]) === base(el) && key(authored[j]) !== key(a) && sig(els[j]) !== sig(el));
        if (!colored(a) && !distinct) return;
        // Theme first: a neutral state fill that sat on its surface's own
        // color showed nothing on the site either.
        if (!colored(a) && Math.abs(Lstar(a) - Lstar(authoredUnder[i])) < 3) return;
        checked++;
        const s = shown[i];
        // A neutral fill turned into a theme shade is not a loss; one that
        // now blends into what it sits on is.
        const lost = colored(a) ? (!s || s.a < 0.5 || !colored(s)) : !visible(s, shownUnder[i]);
        if (lost) items.push(window.__AH.describeNode(el) + ' ' + key(a) + ' -> ' + key(s));
    });
    // States collapsed (Session 18): two states of one component (same
    // base classes, different state) that differed as authored, as fill
    // or as fill vs nothing, now show the same.
    const shownAs = i => (shown[i] && shown[i].a >= 0.5) ? shown[i] : shownUnder[i];
    const authoredAs = i => (authored[i] && authored[i].a >= 0.5) ? authored[i] : authoredUnder[i];
    const collapsed = [];
    groups.forEach(idx => {
        const reps = new Map();
        idx.forEach(i => { const k = sig(els[i]); if (!reps.has(k)) reps.set(k, i); });
        const list = Array.from(reps.values()).slice(0, 8);
        for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
            const i = list[x], j = list[y];
            const ai = authoredAs(i), aj = authoredAs(j);
            const differed = Math.abs(Lstar(ai) - Lstar(aj)) >= 3 || (colored(ai) !== colored(aj)) || Math.max(Math.abs(ai.r - aj.r), Math.abs(ai.g - aj.g), Math.abs(ai.b - aj.b)) >= 40;
            if (differed && near(shownAs(i), shownAs(j))) collapsed.push(window.__AH.describeNode(els[i]) + ' ~ ' + window.__AH.describeNode(els[j]));
        }
    });
    void keep;
    return { checked, lost: items.length, items: items.slice(0, 12), collapsed: collapsed.length, collapsedItems: collapsed.slice(0, 8) };
}

function popupsInPage() {
    return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]'))
        .filter(d => { const r = d.getBoundingClientRect(); return r.width > 40 && r.height > 40 && getComputedStyle(d).visibility !== 'hidden'; })
        .slice(0, 4).map(d => window.__AH.describeNode(d));
}

// ---- one site, one mode ------------------------------------------------------

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SWEEP = !!process.env.AURA_SWEEP;
// Session 25: the phone's scheme (AURA_SCHEME=light: a phone in light
// mode, the sites' light CSS).
const SCHEME = process.env.AURA_SCHEME === 'light' ? 'light' : 'dark';

async function firstVisible(page, sels) {
    for (const sel of sels) {
        try {
            const loc = page.locator(sel);
            const n = Math.min(await loc.count(), 6);
            for (let i = 0; i < n; i++) {
                const l = loc.nth(i);
                if (await l.isVisible({ timeout: 100 })) return l;
            }
        } catch (e) {}
    }
    return null;
}

// Layout Δ (Aura's sheets on vs off) is a whole-page read: at load and
// with the menu open only.
const shotTags = new WeakMap(); // page -> { prefix, n }
async function detect(page, R, withLayout, noSee) {
    const st = shotTags.get(page);
    const tag = st ? st.prefix + '-' + (st.n++) : '';
    const out = {};
    const t0 = Date.now();
    out.read = await page.evaluate(R.lowContrastInPage).catch(e => ({ error: String(e.message).slice(0, 120) }));
    out.meaning = await page.evaluate(meaningLostInPage).catch(e => ({ error: String(e.message).slice(0, 120) }));
    if (withLayout) out.layout = await page.evaluate(R.layoutDiffInPage).catch(e => ({ error: String(e.message).slice(0, 120) }));
    // Session 22 (SEE-1): see-through covering layers, from pixels.
    if (!noSee) out.see = await seeThroughLayers(page).then(x => ({ n: x.seeThrough, items: x.seeThroughItems, layers: x.layers })).catch(e => ({ error: String(e.message).slice(0, 120) }));
    // Session 23 (RD-2, R-6): fills in the site's own colors, from pixels.
    // One screenshot for both pixel detectors (a heavy page's screenshot
    // takes seconds: CNN 5 s).
    const shot = noSee ? null : await page.screenshot({ scale: 'css', type: 'png' }).then(b => b.toString('base64')).catch(() => null);
    // Session 25: AURA_SHOT_DIR keeps each state's frame, to judge flags.
    if (shot && tag && process.env.AURA_SHOT_DIR) { try { fs.writeFileSync(path.join(process.env.AURA_SHOT_DIR, tag + '.png'), Buffer.from(shot, 'base64')); } catch (e) {} }
    if (!noSee) out.siteColor = await siteColorFills(page, shot).catch(e => ({ error: String(e.message).slice(0, 120) }));
    // Session 24 (BL-3): each control's shape, from pixels; compared with
    // theming off by state in the table.
    if (!noSee) out.shape = await controlShapes(page, shot).catch(e => ({ error: String(e.message).slice(0, 120) }));
    out.ms = Date.now() - t0;
    out.popups = await page.evaluate(popupsInPage).catch(() => []);
    // Layers the engine's backstop decided (its catch rate).
    out.backstop = await page.evaluate(() => Array.from(document.querySelectorAll('[data-aura-backstop]')).slice(0, 8)
        .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''))).catch(() => []);
    const strip = x => x && !x.error ? {
        overlap: x.overlap, overlapItems: (x.overlapItems || []).slice(0, 6), low: x.low, items: (x.items || []).slice(0, 6),
        lowControl: x.lowControl, controlItems: (x.controlItems || []).slice(0, 6), lowIcon: x.lowIcon, iconItems: (x.iconItems || []).slice(0, 6),
        slab: x.slab, slabItems: (x.slabItems || []).slice(0, 6), checked: x.checked,
    } : x;
    out.read = strip(out.read);
    if (out.layout && !out.layout.error) out.layout = { changed: out.layout.changed, checked: out.layout.checked, top: out.layout.top.slice(0, 4) };
    return out;
}

async function runSite(browser, site, mode, R, blockerAll) {
    let blocker = blockerAll;
    const res = { site: site.id, cat: site.cat, mode: mode.label, theme: mode.theme, scheme: SCHEME, states: {}, notes: [] };
    const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], colorScheme: SCHEME });
    try {
        const themed = mode.theme !== 'none';
        await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed, themeData: themed ? R.themeData(R.THEMES[mode.theme]) : null }) + ';' });
        await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
        await ctx.addInitScript({ path: path.join(HERE, 'safari-cs.js') });
        if (themed) for (const s of mode.scripts) await ctx.addInitScript({ content: s });
        let pageHost = new URL(site.url).hostname;
        if (mode.raw) blocker = { block: [], hide: [] };
        const hideCss = blocker.hide.filter(t => ruleApplies(t, site.url, pageHost)).map(t => t.selector + ' { display: none !important; }').join('\n');
        if (hideCss) await ctx.addInitScript({ content: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(hideCss)};(document.head||document.documentElement).appendChild(s);document.addEventListener('DOMContentLoaded',function(){document.head.appendChild(s);});})();` });
        let blocked = 0;
        await ctx.route('**/*', route => {
            const u = route.request().url();
            if (blocker.block.some(t => ruleApplies(t, u, pageHost))) { blocked++; return route.abort(); }
            return route.continue();
        });
        const page = await ctx.newPage();
        page.setDefaultTimeout(8000);
        if (process.env.AURA_SHOT_DIR) shotTags.set(page, { prefix: site.id + '-' + (themed ? res.theme || 'on' : 'off'), n: 0 });
        let cdp = null;
        try {
            cdp = await ctx.newCDPSession(page);
            await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'color-gamut', value: 'p3' }, { name: 'prefers-color-scheme', value: SCHEME }] });
        } catch (e) {}
        const errors = [];
        page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)));
        let resp = null;
        try { resp = await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30000 }); } catch (e) { res.notes.push('goto: ' + String(e.message).split('\n')[0].slice(0, 80)); }
        res.status = resp ? resp.status() : null;
        await sleep(5000);
        const title = await page.title().catch(() => '');
        const bodyText = await page.evaluate(() => (document.body && document.body.innerText || '').slice(0, 400)).catch(() => '');
        if ((res.status && res.status >= 400) || /captcha|are you a robot|access denied|verify you are human|unusual traffic|you've been blocked|blocked by network security|request blocked|pardon our interruption/i.test(title + ' ' + bodyText)) {
            res.wall = true;
            res.notes.push('bot wall / error ' + res.status);
            return res;
        }
        // Session 21: performance at load (Aura's tasks from navigation to
        // now, before the detectors run their own reads).
        res.perf = { load: await page.evaluate(() => {
            const T = (window.__AH && window.__AH.tasks) || [];
            const nav = performance.getEntriesByType('navigation')[0];
            const fcp = performance.getEntriesByName('first-contentful-paint')[0];
            return { auraMs: Math.round(T.reduce((s, t) => s + t[1], 0)), auraMax: Math.round(T.reduce((m, t) => Math.max(m, t[1]), 0)), over50: T.filter(t => t[1] > 50).length,
                loadMs: nav ? Math.round(nav.loadEventStart) : null, fcp: fcp ? Math.round(fcp.startTime) : null, els: document.getElementsByTagName('*').length };
        }).catch(() => null) };
        res.states.load = await detect(page, R, true);
        // A scroll pass: 2 s at 20 px a frame, then a fast flick (3 screens
        // every 150 ms for 1 s); frame time and Aura's tasks in each, then
        // the detectors once the flick has stopped (1.5 s). Session 23's
        // gate (AURA_GATE) skips it: performance is measured on its own.
        if (!GATE) try {
            const t0 = await page.evaluate(() => performance.now());
            await page.evaluate(() => new Promise(r => { const end = performance.now() + 2000; const step = () => { window.scrollBy(0, 20); if (performance.now() < end) requestAnimationFrame(step); else r(); }; requestAnimationFrame(step); }));
            const t1 = await page.evaluate(() => performance.now());
            const f0 = Date.now(); while (Date.now() - f0 < 1000) { await page.evaluate(() => window.scrollBy(0, innerHeight * 3)).catch(() => {}); await sleep(150); }
            const t2 = await page.evaluate(() => performance.now());
            await sleep(1500);
            res.perf.scroll = await page.evaluate(([t0, t1, t2]) => {
                const T = (window.__AH && window.__AH.tasks) || [];
                const fr = (window.__AH && window.__AH.frames) || [];
                const w = (a, b) => {
                    const f = fr.filter(t => t >= a && t <= b); const g = []; for (let i = 1; i < f.length; i++) g.push(f[i] - f[i - 1]);
                    const ts = T.filter(t => t[0] >= a && t[0] < b);
                    return { frame: g.length ? Math.round((f[f.length - 1] - f[0]) / g.length * 10) / 10 : null, dropped: g.reduce((s, x) => s + Math.max(0, Math.round(x / 16.67) - 1), 0),
                        auraMs: Math.round(ts.reduce((s, t) => s + t[1], 0)), auraMax: Math.round(ts.reduce((m, t) => Math.max(m, t[1]), 0)) };
                };
                return { normal: w(t0, t1), flick: w(t1, t2) };
            }, [t0, t1, t2]).catch(() => null);
            // The scroll state reads the same layers 2 s later.
            res.states.flick = await detect(page, R, false, true);
            await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
            await sleep(800);
        } catch (e) { res.notes.push('scroll pass: ' + String(e.message).slice(0, 60)); }
        // The page's own fill (theming off): which sites are already dark.
        if (mode.theme === 'none') res.pageFill = await page.evaluate(() => {
            for (const el of [document.body, document.documentElement]) {
                if (!el) continue;
                const c = getComputedStyle(el).backgroundColor;
                if (!/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(c)) return c;
            }
            return 'rgb(255, 255, 255)';
        }).catch(() => null);
        // Scroll one screen (touch emulation ignores the wheel).
        await page.evaluate(() => window.scrollBy(0, innerHeight * 0.9)).catch(() => {});
        await sleep(1500);
        res.states.scroll = await detect(page, R);
        // A page that can't scroll (a hidden consent banner whose script
        // still locks the page, an overlay left on): scrollY stays 0.
        res.scrollLock = await page.evaluate(() => {
            if (window.scrollY > 0) return null;
            const docH = document.documentElement.scrollHeight;
            if (docH <= innerHeight * 1.2) return null;
            const ov = el => getComputedStyle(el).overflowY;
            return { html: ov(document.documentElement), body: document.body ? ov(document.body) : '', htmlClass: String(document.documentElement.className).slice(0, 80), bodyClass: document.body ? String(document.body.className).slice(0, 80) : '' };
        }).catch(() => null);
        await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        await sleep(600);
        // Search: focus the main field and type 3 letters.
        let field = await firstVisible(page, (site.search || []).concat(GENERIC.search));
        if (!field) {
            const opener = await firstVisible(page, GENERIC.searchOpen);
            if (opener) { await opener.tap({ timeout: 3000 }).catch(() => {}); await sleep(900); field = await firstVisible(page, (site.search || []).concat(GENERIC.search)); }
        }
        if (field) {
            await field.tap({ timeout: 3000 }).catch(() => field.focus().catch(() => {}));
            await sleep(300);
            await page.keyboard.type('new', { delay: 140 }).catch(() => {});
            await sleep(1600);
            res.states.search = await detect(page, R);
            // Session 21 sweep (AURA_SWEEP): no Escape, which could dismiss a
            // site popup that happens to be open; the field is blurred.
            if (!SWEEP) await page.keyboard.press('Escape').catch(() => {});
            await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()).catch(() => {});
            await sleep(500);
        } else res.notes.push('no search field');
        // The first select / combobox / date field.
        // The sweep's scope is the menu or search, view only: no select
        // fields or accordions.
        const sel = SWEEP ? null : await firstVisible(page, (site.select || []).concat(GENERIC.select));
        if (sel) {
            await sel.tap({ timeout: 3000 }).catch(() => {});
            await sleep(1200);
            res.states.select = await detect(page, R);
            await page.keyboard.press('Escape').catch(() => {});
            await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()).catch(() => {});
            await sleep(500);
        }
        // The ☰ menu: opened, read, closed with the same control.
        const menu = await firstVisible(page, (site.menu || []).concat(GENERIC.menu));
        if (menu) {
            await menu.tap({ timeout: 3000 }).catch(() => {});
            await sleep(1500);
            res.states.menu = await detect(page, R, true);
            await menu.tap({ timeout: 2000 }).catch(() => SWEEP ? null : page.keyboard.press('Escape').catch(() => {}));
            await sleep(700);
        } else res.notes.push('no menu');
        // The first accordion, disclosure or carousel arrow.
        const more = SWEEP ? null : await firstVisible(page, (site.more || []).concat(GENERIC.more));
        if (more) {
            await more.tap({ timeout: 3000 }).catch(() => {});
            await sleep(1200);
            res.states.more = await detect(page, R);
        }
        // Whatever showed on its own by now (read only).
        await sleep(GATE ? 1500 : 2500);
        const pops = await page.evaluate(popupsInPage).catch(() => []);
        if (pops.length) res.states.popup = await detect(page, R);
        // Session 23 (BL-1): state rules forced and every field focused.
        await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        if (!NO_STATES) res.states.fields = { stateCheck: await stateFailures(page, cdp).catch(e => ({ error: String(e.message).slice(0, 120) })) };
        // Session 23: one level deeper (an article, product, listing,
        // recipe, thread), view only: scrolled to the bottom, "more" and
        // comment sections opened to read them, every field focused.
        if (!site.form && !DEEP_OFF) await deepPage(page, cdp, R, res);
        res.errors = errors.slice(0, 5);
        res.blocked = blocked;
    } catch (e) {
        res.notes.push('error: ' + String(e.message).split('\n')[0].slice(0, 100));
    } finally {
        await ctx.close().catch(() => {});
    }
    return res;
}

const DEEP_OFF = !!process.env.AURA_NO_DEEP;
const GATE = !!process.env.AURA_GATE;
// Session 24: the shape gate skips the forced-state detector (the slow
// part of a run); flagged sites get it in their own run.
const NO_STATES = !!process.env.AURA_NO_STATES;
function deepLinksInPage() {
    const host = location.hostname.replace(/^(www|m)\./, '');
    const bad = /login|log-in|signin|sign-in|signup|sign-up|register|account|cart|checkout|basket|subscribe|privacy|terms|cookie|legal|help|support|about|contact|careers|jobs|advert|download|apps?\/|logout|settings|preferences|password|newsletter|gift-?card|store-locator/i;
    const cands = [];
    for (const a of document.querySelectorAll('a[href]')) {
        let u;
        try { u = new URL(a.href); } catch (e) { continue; }
        if (!/^https?:$/.test(u.protocol)) continue;
        const h = u.hostname.replace(/^(www|m)\./, '');
        if (h !== host && !h.endsWith('.' + host) && !host.endsWith('.' + h)) continue;
        if (u.pathname === location.pathname || u.pathname.length < 6 || bad.test(u.pathname + u.search)) continue;
        const r = a.getBoundingClientRect();
        if (r.width < 40 || r.height < 10 || getComputedStyle(a).visibility !== 'visible') continue;
        const t = (a.innerText || '').trim();
        const score = Math.min(t.length, 80) + u.pathname.split('/').filter(Boolean).length * 6 + (/\d{3,}|[a-z]+-[a-z]+-[a-z]+/i.test(u.pathname) ? 25 : 0) - (r.top > innerHeight * 3 ? 20 : 0);
        cands.push([score, u.href]);
    }
    cands.sort((a, b) => b[0] - a[0]);
    return Array.from(new Set(cands.map(c => c[1]))).slice(0, 3);
}
// Controls that open more of the page to read: comments, replies, "more".
function expandInPage() {
    const ok = /(more|comments?|repl(y|ies)|show all|read more|expand|view all|see all|continue reading|load more)/i;
    const no = /(sign|log ?in|subscribe|buy|cart|add to|follow|join|vote|share|download|accept|reject|agree|close|dismiss|cookie|consent|install|open app|get app|report|delete|submit|post|send|upgrade|try|start|book|order|reserve|donate)/i;
    const out = [];
    for (const e of document.querySelectorAll('button, summary, [role="button"], details > summary')) {
        if (out.length >= 3) break;
        const t = (e.innerText || e.getAttribute('aria-label') || '').trim();
        if (!t || t.length > 40 || !ok.test(t) || no.test(t)) continue;
        if (e.closest('a[href], form, [role="dialog"], [aria-modal="true"], header, nav')) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 10 || r.height < 10 || getComputedStyle(e).visibility !== 'visible') continue;
        e.setAttribute('data-s23-more', String(out.length));
        out.push(t.slice(0, 30));
    }
    return out;
}
// One deep page per site for every mode (news home pages change their
// links between runs, and an A/B needs the same article): the first job's
// choice is pinned, kept in the results file (deepHref) for resumed runs,
// and the site's other jobs wait for it.
const DEEP_PIN = new Map();
async function deepPage(page, cdp, R, res) {
    const home = page.url();
    let pin = DEEP_PIN.get(res.site), release = null;
    if (pin && pin.then) pin = await Promise.race([pin, sleep(120000).then(() => null)]);
    if (!pin) DEEP_PIN.set(res.site, new Promise(r => { release = r; }));
    const links = pin ? [pin] : await page.evaluate(deepLinksInPage).catch(() => []);
    const settle = href => { if (release) { DEEP_PIN.set(res.site, href); release(href); release = null; } };
    if (!links.length) { settle(null); res.notes.push('no deep link'); return; }
    let reached = null;
    for (const href of links.slice(0, 2)) {
        try { await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 25000 }); } catch (e) { continue; }
        await sleep(GATE ? 3500 : 4500);
        const title = await page.title().catch(() => '');
        const bodyText = await page.evaluate(() => (document.body && document.body.innerText || '').slice(0, 300)).catch(() => '');
        if (/captcha|are you a robot|access denied|verify you are human|unusual traffic|pardon our interruption/i.test(title + ' ' + bodyText)) continue;
        reached = href;
        break;
    }
    settle(reached);
    if (!reached) { res.notes.push('deep page not reached'); return; }
    res.deep = reached.replace(/[?#].*$/, '');
    res.deepHref = reached;
    res.states.deep = await detect(page, R);
    if (!NO_STATES) res.states.deepFields = { stateCheck: await stateFailures(page, cdp).catch(e => ({ error: String(e.message).slice(0, 120) })) };
    // To the bottom (a few steps: lazy sections load on the way).
    for (let i = 0; i < 6; i++) {
        await page.evaluate(() => window.scrollBy(0, innerHeight * 2.5)).catch(() => {});
        await sleep(600);
    }
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)).catch(() => {});
    await sleep(1200);
    res.states.deepBottom = await detect(page, R);
    // Comments, replies, "more": opened to read (view only).
    const opened = await page.evaluate(expandInPage).catch(() => []);
    if (opened.length) {
        for (let i = 0; i < opened.length; i++) {
            const loc = page.locator('[data-s23-more="' + i + '"]').first();
            await loc.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
            await loc.tap({ timeout: 2500 }).catch(() => loc.click({ timeout: 2000 }).catch(() => {}));
            await sleep(1200);
        }
        if (page.url().replace(/#.*$/, '') !== reached.replace(/#.*$/, '')) { res.notes.push('expand navigated'); return; }
        res.expanded = opened;
        res.states.deepMore = await detect(page, R);
    }
}

// ---- driver ---------------------------------------------------------------

function engineScripts(dir) {
    process.env.AURA_EXT_DIR = dir;
    delete require.cache[require.resolve('./run.js')];
    const R = require('./run.js');
    return { R, scripts: R.auraScripts() };
}

async function main() {
    const argv = process.argv.slice(2);
    const opt = { workers: 3 };
    for (let i = 0; i < argv.length; i++) {
        const k = argv[i];
        if (k === '--run') opt.run = argv[++i];
        else if (k === '--sites') opt.sites = argv[++i].split(',');
        else if (k === '--cats') opt.cats = argv[++i].split(',');
        else if (k === '--workers') opt.workers = parseInt(argv[++i], 10);
        else if (k === '--out') opt.out = argv[++i];
        else if (k === '--table') opt.table = argv[++i];
        else throw new Error('unknown arg ' + k);
    }
    if (opt.table) { console.log(table(opt.table)); console.log('\n' + perfTable(opt.table)); console.log('\n' + shapeTable(opt.table)); return; }
    // Modes: none | label=<dir>:theme | label:theme (dir: this tree).
    const modes = (opt.run || 'none,new:dark').split(',').map(m => {
        if (m === 'none') return { label: 'off', theme: 'none', dir: RES };
        if (m === 'raw') return { label: 'raw', theme: 'none', dir: RES, raw: true };
        const [lhs, theme] = m.split(/:(?=[a-z]+$)/);
        const [label, dir] = lhs.split('=');
        return { label, theme, dir: dir ? path.resolve(dir) : RES };
    });
    for (const m of modes) { const e = engineScripts(m.dir); m.scripts = e.scripts; m.R = e.R; }
    const R = modes[0].R;
    let sites = CORPUS;
    if (opt.sites) sites = sites.filter(s => opt.sites.includes(s.id));
    if (opt.cats) sites = sites.filter(s => opt.cats.includes(s.cat));
    const out = opt.out || path.join(HERE, 'out', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-corpus');
    fs.mkdirSync(out, { recursive: true });
    const blocker = blockerRules();
    const launch = { headless: true };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launch.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    let browser = await pw.chromium.launch(launch);
    // Session 22: a browser the system killed (memory pressure on a full
    // disk) is relaunched and the job run again, once.
    let relaunching = null;
    const ensureBrowser = async () => {
        if (browser.isConnected()) return;
        if (!relaunching) relaunching = pw.chromium.launch(launch).then(b => { browser = b; relaunching = null; });
        await relaunching;
    };
    // Resume: a site and mode already in the results file is skipped.
    const file0 = path.join(out, 'results.jsonl');
    const doneKeys = new Set(fs.existsSync(file0) ? fs.readFileSync(file0, 'utf8').trim().split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return r.site + '|' + r.mode + ':' + r.theme; }) : []);
    if (fs.existsSync(file0)) fs.readFileSync(file0, 'utf8').trim().split('\n').filter(Boolean).forEach(l => { const r = JSON.parse(l); if (r.deepHref && !DEEP_PIN.has(r.site)) DEEP_PIN.set(r.site, r.deepHref); });
    const jobs = [];
    for (const s of sites) for (const m of modes) if (!doneKeys.has(s.id + '|' + m.label + ':' + m.theme)) jobs.push([s, m]);
    let next = 0, done = 0;
    const file = path.join(out, 'results.jsonl');
    async function worker() {
        while (next < jobs.length) {
            const [s, m] = jobs[next++];
            await ensureBrowser();
            let r = await runSite(browser, s, m, m.R || R, blocker).catch(e => ({ site: s.id, mode: m.label, theme: m.theme, states: {}, notes: ['error: ' + String(e.message).slice(0, 80)] }));
            if (!browser.isConnected() || (r.notes || []).some(n => /has been closed/.test(n))) {
                await ensureBrowser();
                r = await runSite(browser, s, m, m.R || R, blocker).catch(e => ({ site: s.id, mode: m.label, theme: m.theme, states: {}, notes: ['error: ' + String(e.message).slice(0, 80)] }));
            }
            fs.appendFileSync(file, JSON.stringify(r) + '\n');
            done++;
            process.stdout.write(`[${done}/${jobs.length}] ${s.id} ${m.label}:${m.theme} ${r.wall ? 'WALL' : Object.keys(r.states).join(',')}\n`);
        }
    }
    await Promise.all(Array.from({ length: opt.workers }, worker));
    await browser.close();
    fs.writeFileSync(path.join(out, 'table.md'), table(out) + '\n\n' + perfTable(out) + '\n\n' + shapeTable(out));
    console.log('Output: ' + out);
}

// Session 21: per site and mode, Aura's time and longest task at load (to
// the end of the 5 s wait) and in the scroll pass (2 s normal, 1 s flick),
// the mean frame time in each, and the delta against theming off where it
// ran. 1x CPU, workers in parallel: compare sites with each other.
function perfTable(dir) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const by = new Map();
    for (const r of rows) { if (!by.has(r.site)) by.set(r.site, {}); by.get(r.site)[r.mode + ':' + r.theme] = r; }
    const L = [];
    L.push('| Site | Cat | Mode | Els | Load Aura ms | Load max task | Tasks > 50 ms | Scroll Aura ms | Scroll max task | Frame normal / flick ms | Dropped normal / flick | vs off: frame normal / flick |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [site, m] of by) {
        const off = m['off:none'];
        const offS = off && off.perf && off.perf.scroll;
        for (const [mk, r] of Object.entries(m)) {
            if (!r.perf) continue;
            const p = r.perf, ld = p.load || {}, sc = p.scroll || {};
            const n = sc.normal || {}, f = sc.flick || {};
            const d = (x, y) => (x != null && y != null) ? ((x >= y ? '+' : '') + Math.round((x - y) / y * 100) + ' %') : '';
            const vs = mk !== 'off:none' && offS ? d(n.frame, offS.normal && offS.normal.frame) + ' / ' + d(f.frame, offS.flick && offS.flick.frame) : '';
            L.push(`| ${site} | ${r.cat} | ${mk} | ${ld.els || ''} | ${ld.auraMs ?? ''} | ${ld.auraMax ?? ''} | ${ld.over50 ?? ''} | ${(n.auraMs || 0) + (f.auraMs || 0)} | ${Math.max(n.auraMax || 0, f.auraMax || 0)} | ${n.frame ?? ''} / ${f.frame ?? ''} | ${n.dropped ?? ''} / ${f.dropped ?? ''} | ${vs} |`);
        }
    }
    return L.join('\n');
}

// Session 24: controls that lost their shape (a fill or an outline that
// showed theming off and shows nothing theming on, same state) and
// chromatic fills that went neutral, per site and themed mode. Only the
// states both runs reached are compared.
function shapeTable(dir) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const by = new Map();
    for (const r of rows) { if (!by.has(r.site)) by.set(r.site, {}); by.get(r.site)[r.mode + ':' + r.theme] = r; }
    const L = ['| Site | Mode | Matched | Lost (fill) | Lost (outline) | Chromatic → neutral | Items |', '|---|---|---|---|---|---|---|'];
    const totals = {};
    for (const [site, m] of by) {
        const off = m['off:none'];
        if (!off || off.wall) continue;
        for (const [mk, r] of Object.entries(m)) {
            if (mk === 'off:none' || r.wall) continue;
            let matched = 0; const lost = [], outline = [], neu = [];
            for (const [st, s] of Object.entries(r.states)) {
                const o = off.states[st];
                if (!o || !o.shape || !s.shape) continue;
                const c = compareShapes(o.shape, s.shape);
                matched += c.matched;
                c.lost.forEach(x => lost.push(st + ': ' + x));
                c.outline.forEach(x => outline.push(st + ': ' + x));
                c.neutralized.forEach(x => neu.push(st + ': ' + x));
            }
            const t = totals[mk] || (totals[mk] = { sites: 0, lost: 0, outline: 0, neu: 0, flagged: 0 });
            t.sites++; t.lost += lost.length; t.outline += outline.length; t.neu += neu.length; if (lost.length || outline.length) t.flagged++;
            if (!lost.length && !outline.length && !neu.length) continue;
            L.push(`| ${site} | ${mk} | ${matched} | ${lost.length} | ${outline.length} | ${neu.length} | ${lost.concat(outline).slice(0, 4).concat(neu.slice(0, 2)).join('<br>').replace(/\|/g, '/')} |`);
        }
    }
    L.push('');
    for (const [mk, t] of Object.entries(totals)) L.push(`- **${mk}**: ${t.sites} sites; lost fill ${t.lost}, lost outline ${t.outline} (${t.flagged} sites); chromatic → neutral ${t.neu}`);
    return L.join('\n');
}

// Per site and mode: each detector's count summed over states, and the
// states a finding shows in; Aura-caused = more than with theming off in
// the same state.
function table(dir) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const by = new Map();
    for (const r of rows) { if (!by.has(r.site)) by.set(r.site, {}); by.get(r.site)[r.mode + ':' + r.theme] = r; }
    const modes = Array.from(new Set(rows.map(r => r.mode + ':' + r.theme)));
    const metric = (st, k) => {
        if (!st) return 0;
        if (k === 'meaning') return st.meaning && st.meaning.lost || 0;
        if (k === 'collapsed') return st.meaning && st.meaning.collapsed || 0;
        if (k === 'layout') return st.layout && st.layout.changed || 0;
        if (k === 'see') return st.see && st.see.n || 0;
        if (k === 'siteColor') return st.siteColor && st.siteColor.n || 0;
        if (k === 'states') return st.stateCheck && st.stateCheck.n || 0;
        return st.read && st.read[k] || 0;
    };
    const KEYS = ['overlap', 'see', 'siteColor', 'states', 'low', 'lowControl', 'lowIcon', 'slab', 'meaning', 'collapsed', 'layout'];
    const L = [];
    L.push('| Site | Cat | Mode | States | Text over text | See-through layers | Site-color fills | State failures | Text < 3:1 | Control < 4.5 | Icons < 3 | Bright slabs | Meaning lost | States collapsed | Layout Δ | Aura-caused (vs off, by state) |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [site, m] of by) {
        const off = m['off:none'];
        for (const mk of modes) {
            const r = m[mk];
            if (!r) continue;
            if (r.wall) { L.push(`| ${site} | ${r.cat} | ${mk} | wall | | | | | | | | | | | | ${r.notes.join('; ')} |`); continue; }
            if (r.scrollLock) r.notes.push('scroll locked (' + JSON.stringify(r.scrollLock).slice(0, 120) + ')');
            const sums = KEYS.map(k => Object.values(r.states).reduce((n, st) => n + metric(st, k), 0));
            const caused = [];
            if (mk !== 'off:none' && off && !off.wall) {
                for (const [stName, st] of Object.entries(r.states)) {
                    const o = off.states[stName];
                    const ks = KEYS.filter(k => metric(st, k) > metric(o, k) + (k === 'low' ? 1 : 0));
                    if (ks.length) caused.push(stName + ':' + ks.map(k => k + '+' + (metric(st, k) - metric(o, k))).join('/'));
                }
            }
            L.push(`| ${site} | ${r.cat} | ${mk} | ${Object.keys(r.states).join(',')} | ${sums.join(' | ')} | ${caused.join(' ')}${r.scrollLock ? ' **scroll locked**' : ''} |`);
        }
    }
    return L.join('\n');
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
else module.exports = { CORPUS, shapeTable };
