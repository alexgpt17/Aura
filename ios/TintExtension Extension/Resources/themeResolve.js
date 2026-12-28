/**
 * Pure theme resolution helpers (site > time-based > global) + host matching.
 * Loaded before content.js; also required by Jest.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AuraThemeResolve = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function parseHHMM(value) {
        var parts = String(value || '0:0').split(':');
        var h = parseInt(parts[0], 10) || 0;
        var m = parseInt(parts[1], 10) || 0;
        return h * 60 + m;
    }

    /**
     * True when hostname equals a listed host or is a subdomain suffix match
     * (e.g. www.google.com matches "google.com").
     */
    function hostMatches(hostname, matchHosts) {
        if (!hostname || !matchHosts || !matchHosts.length) return false;
        var host = String(hostname).toLowerCase();
        for (var i = 0; i < matchHosts.length; i++) {
            var h = String(matchHosts[i] || '').toLowerCase();
            if (!h) continue;
            if (host === h || host.endsWith('.' + h)) return true;
        }
        return false;
    }

    /**
     * Concatenate CSS from every SITE_FIXES-style entry whose host matches
     * and isn't in the entry's `exclude` list (same suffix matching).
     * @param {string} hostname
     * @param {Array<{match: string[], exclude?: string[], css: string}>} siteFixes
     */
    function getSiteFix(hostname, siteFixes) {
        if (!hostname || !siteFixes || !siteFixes.length) return '';
        var out = [];
        for (var i = 0; i < siteFixes.length; i++) {
            var entry = siteFixes[i];
            if (entry && hostMatches(hostname, entry.match) && !hostMatches(hostname, entry.exclude)) {
                out.push(entry.css || '');
            }
        }
        return out.join('\n');
    }

    /**
     * Sunrise and sunset on `date` at a place, in minutes since local
     * midnight (the device's time zone that day). NOAA's solar equations
     * (fractional year, equation of time, declination; the sun's center at
     * 90.833° for refraction). Null during polar day or night.
     * @param {Date} date
     * @param {number} lat
     * @param {number} lon - degrees east (west negative)
     */
    function sunTimes(date, lat, lon) {
        if (!date || !isFinite(lat) || !isFinite(lon)) return null;
        var start = new Date(date.getFullYear(), 0, 1);
        var dayOfYear = Math.floor((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000) + 1;
        var g = 2 * Math.PI / 365 * (dayOfYear - 1);
        var eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
            - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
        var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
            + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
        var latRad = lat * Math.PI / 180;
        var cosHa = Math.cos(90.833 * Math.PI / 180) / (Math.cos(latRad) * Math.cos(decl)) - Math.tan(latRad) * Math.tan(decl);
        if (cosHa > 1 || cosHa < -1) return null;
        var ha = Math.acos(cosHa) * 180 / Math.PI;
        // The device's UTC offset at local noon that day (daylight time included).
        var noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
        var offset = -noon.getTimezoneOffset();
        var wrap = function (m) { return ((Math.round(m) % 1440) + 1440) % 1440; };
        return {
            sunrise: wrap(720 - 4 * (lon + ha) - eqTime + offset),
            sunset: wrap(720 - 4 * (lon - ha) - eqTime + offset),
        };
    }

    /**
     * The schedule's theme for now: the day theme between the day and night
     * start times (or, in sunset mode, between today's sunrise and sunset at
     * the saved place), else the night theme; null when the rule is off or
     * has no theme for this part of the day.
     * @param {object|null} rule
     * @param {number} [mins] - minutes since midnight; defaults to now
     * @param {Date} [now] - the day for sunrise and sunset; defaults to today
     */
    function resolveTimeBasedTheme(rule, mins, now) {
        if (!rule || rule.enabled !== true) return null;

        var dayColors = rule.dayThemeColors;
        var nightColors = rule.nightThemeColors;
        if (!dayColors && !nightColors) return null;

        var date = now || new Date();
        var minutes = mins;
        if (minutes == null || !isFinite(minutes)) {
            minutes = date.getHours() * 60 + date.getMinutes();
        }

        var dayStart = parseHHMM(rule.dayStartTime || '07:00');
        var nightStart = parseHHMM(rule.nightStartTime || '19:00');
        if (rule.mode === 'sunset') {
            var lat = rule.latitude != null ? Number(rule.latitude) : Number(rule.locationLat);
            var lon = rule.longitude != null ? Number(rule.longitude) : Number(rule.locationLon);
            var sun = sunTimes(date, lat, lon);
            if (sun) {
                dayStart = sun.sunrise;
                nightStart = sun.sunset;
            }
        }

        var isDay;
        if (dayStart <= nightStart) {
            isDay = minutes >= dayStart && minutes < nightStart;
        } else {
            isDay = minutes >= dayStart || minutes < nightStart;
        }

        var chosen = isDay ? dayColors : nightColors;
        return chosen || null;
    }

    /**
     * The per-site entry for a host (Session 17 audit, A-2): the app saves
     * a site as typed ("nytimes.com"), Safari's host is "www.nytimes.com",
     * and an exact lookup missed it, so a site's own theme or its "off"
     * never applied there. Exact key first, then the longest saved domain
     * the host is in ("www." on either side ignored).
     */
    function siteThemeFor(siteThemes, hostname) {
        if (!siteThemes || !hostname) return null;
        var host = String(hostname).toLowerCase();
        if (siteThemes[host]) return siteThemes[host];
        var bare = host.replace(/^www\./, '');
        var best = null, bestLen = 0;
        for (var key in siteThemes) {
            if (!Object.prototype.hasOwnProperty.call(siteThemes, key) || !siteThemes[key]) continue;
            var k = String(key).toLowerCase().replace(/^www\./, '');
            if (!k) continue;
            if ((bare === k || bare.endsWith('.' + k)) && k.length > bestLen) { best = siteThemes[key]; bestLen = k.length; }
        }
        return best;
    }

    /**
     * Precedence: per-site theme > time-based day/night > global theme.
     * @param {object|null} themeData
     * @param {string} hostname
     * @param {number} [mins] - optional override for time-based tests
     */
    function resolveTheme(themeData, hostname, mins) {
        if (!themeData) return null;
        var host = hostname || '';
        // A per-site entry wins either way: "Disabled" for a site
        // (enabled: false) turns Aura off there instead of falling through
        // to the time-based or global theme (X-4); applyTheme removes the
        // theme and its cache key for it.
        var siteTheme = siteThemeFor(themeData.siteThemes, host);
        if (siteTheme) {
            return siteTheme;
        }

        var timed = resolveTimeBasedTheme(themeData.timeBasedRule, mins);
        if (timed) return timed;

        return themeData.globalTheme || null;
    }

    /**
     * Per-site theme cache: the resolved theme kept in the page's own
     * localStorage, so the next load can apply it synchronously at
     * document_start instead of waiting for extension storage. It holds
     * exactly the fields applyTheme keys on, so a cached apply and the
     * storage apply that follows produce the same stylesheet (and the
     * storage apply is a no-op when nothing changed).
     */
    var THEME_CACHE_KEY = '__aura';
    var THEME_CACHE_VERSION = 1;
    var THEME_CACHE_MAX_CHARS = 2048;
    var CACHE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+\s*)?\))$/;
    var CACHE_GRADIENT_RE = /^[\w\s#%().,-]{1,512}$/;
    var CACHE_TYPES = { color: 1, gradient: 1, image: 1, split: 1 };

    /** @returns {string|null} null when this theme must not be cached. */
    function serializeThemeCache(theme) {
        if (!theme || theme.enabled === false || theme.nativeDarkModeEnabled) return null;
        var entry = {
            v: THEME_CACHE_VERSION,
            id: theme.id == null ? null : String(theme.id),
            background: theme.background,
            text: theme.text,
            link: theme.link,
            backgroundType: theme.backgroundType || null,
            backgroundGradient: theme.backgroundGradient || null,
        };
        var json = JSON.stringify(entry);
        return parseThemeCache(json) ? json : null;
    }

    /** Validated theme from a cache string, or null for anything else. */
    function parseThemeCache(str) {
        if (typeof str !== 'string' || !str || str.length > THEME_CACHE_MAX_CHARS) return null;
        var e;
        try { e = JSON.parse(str); } catch (err) { return null; }
        if (!e || typeof e !== 'object' || e.v !== THEME_CACHE_VERSION) return null;
        if (!CACHE_COLOR_RE.test(String(e.background || ''))) return null;
        if (!CACHE_COLOR_RE.test(String(e.text || ''))) return null;
        if (!CACHE_COLOR_RE.test(String(e.link || ''))) return null;
        if (e.backgroundType != null && !CACHE_TYPES[e.backgroundType]) return null;
        if (e.backgroundGradient != null
            && (typeof e.backgroundGradient !== 'string' || !CACHE_GRADIENT_RE.test(e.backgroundGradient))) return null;
        if (e.id != null && (typeof e.id !== 'string' || e.id.length > 64)) return null;
        return {
            enabled: true,
            id: e.id,
            background: e.background,
            text: e.text,
            link: e.link,
            backgroundType: e.backgroundType,
            backgroundGradient: e.backgroundGradient,
        };
    }

    /**
     * Google's own apps on google.com subdomains (Forms/Docs, Gmail, Drive,
     * ...). The google.com SITE_FIXES and Google-only passes are written for
     * Search, Images and AI Mode; they don't apply to these.
     */
    var GOOGLE_APP_HOSTS = [
        'docs.google.com', 'mail.google.com', 'drive.google.com', 'calendar.google.com',
        'meet.google.com', 'keep.google.com', 'photos.google.com', 'myaccount.google.com',
        'accounts.google.com', 'play.google.com', 'news.google.com', 'translate.google.com',
        'sites.google.com', 'classroom.google.com', 'gemini.google.com',
    ];
    function isGoogleSearchHost(hostname) {
        return hostMatches(hostname, ['google.com']) && !hostMatches(hostname, GOOGLE_APP_HOSTS);
    }

    return {
        GOOGLE_APP_HOSTS: GOOGLE_APP_HOSTS,
        isGoogleSearchHost: isGoogleSearchHost,
        parseHHMM: parseHHMM,
        hostMatches: hostMatches,
        getSiteFix: getSiteFix,
        resolveTimeBasedTheme: resolveTimeBasedTheme,
        sunTimes: sunTimes,
        resolveTheme: resolveTheme,
        THEME_CACHE_KEY: THEME_CACHE_KEY,
        siteThemeFor: siteThemeFor,
        serializeThemeCache: serializeThemeCache,
        parseThemeCache: parseThemeCache,
    };
});
