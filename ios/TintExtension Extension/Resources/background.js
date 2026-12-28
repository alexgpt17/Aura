// Background script - Syncs App Group → browser.storage.local on extension load
// iOS Safari: Must use sendNativeMessage (not sendMessage) to reach native handler
// This runs when Safari loads the extension

// Verbose tracing only — flip to true when diagnosing a sync issue.
// Genuine console.error calls on unexpected-failure paths stay on regardless.
var AURA_DEBUG_LOGGING = false;

if (AURA_DEBUG_LOGGING) console.log("Tint background script: LOADING - This should appear in Safari console");
if (AURA_DEBUG_LOGGING) console.log("Tint background: browser.runtime.sendNativeMessage exists?", typeof browser.runtime.sendNativeMessage);
if (AURA_DEBUG_LOGGING) console.log("Tint background: browser.runtime exists?", typeof browser.runtime);

// Keep track of last sync time to prevent excessive syncing
let lastSyncTime = 0;
let lastStorageWriteTime = 0;
const MIN_SYNC_INTERVAL = 5000; // 5 seconds minimum between syncs
const MIN_STORAGE_WRITE_INTERVAL = 1000; // 1 second minimum between storage writes
let lastKnownTheme = null;
let pendingWrite = null;

/**
 * Syncs theme data from App Group to browser.storage.local
 * Called on initial load and when content scripts request updates
 */
function stableStringify(value) {
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    if (value && typeof value === 'object') {
        return '{' + Object.keys(value).sort()
            .filter(k => value[k] !== undefined)
            .map(k => JSON.stringify(k) + ':' + stableStringify(value[k]))
            .join(',') + '}';
    }
    return JSON.stringify(value);
}

// Native messaging: Safari's documented form returns a promise; older
// Safari only called the callback. Use the promise when there is one, the
// callback otherwise (Dec 28: callbacks that never fired left a stale copy
// in storage, so Safari kept showing an old theme).
const NATIVE_APP_ID = "com.theauradevs.aura.SafariExtension";
function nativeMessage(message, timeoutMs) {
    return new Promise((resolve, reject) => {
        let done = false;
        const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
        const timer = setTimeout(() => finish(reject, new Error("Native message timeout")), timeoutMs);
        let result;
        try {
            result = browser.runtime.sendNativeMessage(NATIVE_APP_ID, message);
        } catch (e) {
            result = undefined;
        }
        if (result && typeof result.then === "function") {
            result.then(r => finish(resolve, r), e => finish(reject, e));
            return;
        }
        try {
            browser.runtime.sendNativeMessage(NATIVE_APP_ID, message, (r) => {
                if (browser.runtime.lastError) finish(reject, new Error(browser.runtime.lastError.message));
                else finish(resolve, r);
            });
        } catch (e) {
            finish(reject, e);
        }
    });
}

// What the extension last did, reported to the app (Settings → Safari
// status) so a stuck theme can be explained without Web Inspector.
const lastStatus = { nativeOk: null, nativeAt: 0, wroteAt: 0, error: null };
function themeLabel(t) {
    if (!t) return null;
    return { name: t.name || null, background: t.background || null, enabled: t.enabled !== false };
}
let statusTimer = null;
function reportStatus(stored) {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
        const data = stored || {};
        const status = {
            at: Date.now(),
            nativeOk: lastStatus.nativeOk,
            nativeAt: lastStatus.nativeAt,
            wroteAt: lastStatus.wroteAt,
            error: lastStatus.error,
            stored: {
                globalTheme: themeLabel(data.globalTheme),
                schedule: !!(data.timeBasedRule && data.timeBasedRule.enabled),
                sites: data.siteThemes ? Object.keys(data.siteThemes).length : 0,
                lastSaved: data._lastSaved || null,
            },
        };
        nativeMessage({ type: "status", status: JSON.stringify(status) }, 3000).catch(() => {});
    }, 300);
}

async function syncThemeFromAppGroup() {
    try {
        if (AURA_DEBUG_LOGGING) console.log("Tint background: Requesting theme sync from native handler via sendNativeMessage");
        
        if (!browser.runtime.sendNativeMessage) {
            const error = new Error("sendNativeMessage is not available");
            console.error("Tint background: ERROR - sendNativeMessage not available!");
            throw error;
        }
        
        const response = await nativeMessage({ type: "syncTheme" }, 3000);
        lastStatus.nativeOk = !!(response && response.themeData);
        lastStatus.nativeAt = Date.now();

        if (response && response.themeData) {
            const newData = response.themeData;
            
            // Get current data to compare
            const currentData = await browser.storage.local.get('tintThemeData');
            
            // Normalize for comparison
            const normalizeForComparison = (data) => {
                if (!data) return null;
                const normalized = JSON.parse(JSON.stringify(data));
                delete normalized._lastUpdated;
                delete normalized._syncCount;
                delete normalized._forceUpdate;
                return normalized;
            };
            
            const currentNormalized = normalizeForComparison(currentData?.tintThemeData);
            const newNormalized = normalizeForComparison(newData);
            
            let themeChanged = false;
            if (!currentNormalized || !newNormalized) {
                themeChanged = currentNormalized !== newNormalized;
            } else {
                // Key-sorted: Swift dictionary key order isn't stable across
                // native round trips, so a plain stringify could report a
                // change (and rewrite storage in every tab) every 5 s.
                const currentStr = stableStringify(currentNormalized);
                const newStr = stableStringify(newNormalized);
                themeChanged = currentStr !== newStr;
                
                if (!themeChanged && currentNormalized.globalTheme && newNormalized.globalTheme) {
                    const currentTheme = currentNormalized.globalTheme;
                    const newTheme = newNormalized.globalTheme;
                    themeChanged =
                        currentTheme.background !== newTheme.background ||
                        currentTheme.text !== newTheme.text ||
                        currentTheme.link !== newTheme.link ||
                        (currentTheme.visited || '') !== (newTheme.visited || '') ||
                        (currentTheme.muted || '') !== (newTheme.muted || '') ||
                        currentTheme.enabled !== newTheme.enabled ||
                        currentTheme.backgroundType !== newTheme.backgroundType ||
                        currentTheme.backgroundGradient !== newTheme.backgroundGradient ||
                        currentTheme.backgroundImage !== newTheme.backgroundImage;
                }
            }
            
            if (themeChanged) {
                if (AURA_DEBUG_LOGGING) console.log("Change detected! Will update storage (debounced).");
                if (AURA_DEBUG_LOGGING) console.log("Tint background: New theme - background:", newData.globalTheme?.background,
                           "text:", newData.globalTheme?.text);
                
                lastKnownTheme = newData.globalTheme;
                
                // Debounce storage write - only write if enough time has passed
                const now = Date.now();
                if (now - lastStorageWriteTime >= MIN_STORAGE_WRITE_INTERVAL) {
                    // Write immediately
                    await writeToStorage(newData);
                    lastStorageWriteTime = now;
                } else {
                    // Debounce - schedule write for later
                    if (pendingWrite) {
                        clearTimeout(pendingWrite);
                    }
                    const delay = MIN_STORAGE_WRITE_INTERVAL - (now - lastStorageWriteTime);
                    if (AURA_DEBUG_LOGGING) console.log("Tint background: Debouncing storage write (" + delay + "ms delay)");
                    const dataToWrite = newData;
                    pendingWrite = setTimeout(() => {
                        writeToStorage(dataToWrite);
                        lastStorageWriteTime = Date.now();
                        pendingWrite = null;
                    }, delay);
                }
            } else {
                if (AURA_DEBUG_LOGGING) console.log("Tint background: Theme unchanged, skipping storage write");
            }
            
            lastStatus.error = null;
            reportStatus(themeChanged ? newData : currentData?.tintThemeData);
            // The app's current settings, for a page that asked (Dec 28: pages
            // apply this directly instead of trusting the stored copy).
            return newData;
        } else {
            if (AURA_DEBUG_LOGGING) console.log("Tint background: No themeData in response from native handler");
            lastStatus.error = "No theme data from the app";
            browser.storage.local.get('tintThemeData').then(d => reportStatus(d && d.tintThemeData)).catch(() => {});
            return false;
        }
    } catch (error) {
        console.error("Tint background: Error syncing theme:", error);
        lastStatus.error = String((error && error.message) || error).slice(0, 200);
        browser.storage.local.get('tintThemeData').then(d => reportStatus(d && d.tintThemeData)).catch(() => {});
        
        // CRITICAL: If native messaging fails, try to preserve existing cache
        // Don't clear storage - let content scripts continue using cached theme
        if (error.message?.includes("timeout") || error.message?.includes("Native message")) {
            console.error("Tint background: Native handler appears to be unresponsive");
            console.error("Tint background: Theme updates may be stuck - preserving cached theme");
            
            // Try to force re-sync by clearing internal state
            lastSyncTime = 0;
            lastStorageWriteTime = 0;
            if (pendingWrite) {
                clearTimeout(pendingWrite);
                pendingWrite = null;
            }
            
            return false;
        }
        
        return false;
    }
}

async function writeToStorage(newData) {
    try {
        const dataToStore = JSON.parse(JSON.stringify(newData));
        dataToStore._lastUpdated = Date.now();
        dataToStore._syncCount = (newData._syncCount || 0) + 1;
        dataToStore._forceUpdate = Math.random();
        
        await browser.storage.local.set({
            tintThemeData: dataToStore
        });
        lastStatus.wroteAt = Date.now();
        if (AURA_DEBUG_LOGGING) console.log("Tint background: Theme data synced to storage successfully");
        
        // Broadcast to tabs
        if (browser.tabs && browser.tabs.query) {
            try {
                const tabs = await browser.tabs.query({});
                const globalTheme = newData.globalTheme;
                
                let messagesSent = 0;
                tabs.forEach(tab => {
                    if (tab.id !== undefined && tab.url) {
                        try {
                            let themeToSend = globalTheme;
                            const tabHostname = new URL(tab.url).hostname;
                            
                            // A disabled site entry is sent as is (enabled:
                            // false), so the tab turns Aura off (X-4).
                            if (newData.siteThemes?.[tabHostname]) {
                                themeToSend = newData.siteThemes[tabHostname];
                            } else if (newData.timeBasedRule?.enabled) {
                                // Approximate day/night here so newly opened tabs
                                // get the right theme immediately; content.js also
                                // re-resolves on a 60s timer.
                                const rule = newData.timeBasedRule;
                                const now = new Date();
                                const mins = now.getHours() * 60 + now.getMinutes();
                                const parse = (v) => {
                                    const p = String(v || '0:0').split(':');
                                    return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
                                };
                                const dayStart = parse(rule.dayStartTime || '07:00');
                                const nightStart = parse(rule.nightStartTime || '19:00');
                                const isDay = dayStart <= nightStart
                                    ? (mins >= dayStart && mins < nightStart)
                                    : (mins >= dayStart || mins < nightStart);
                                const timed = isDay ? rule.dayThemeColors : rule.nightThemeColors;
                                if (timed) themeToSend = timed;
                            }
                            
                            if (themeToSend) {
                                browser.tabs.sendMessage(tab.id, {
                                    type: "UPDATE_THEME",
                                    theme: themeToSend,
                                    themeData: newData
                                }).then(() => {
                                    messagesSent++;
                                }).catch(() => {});
                            }
                        } catch (e) {}
                    }
                });
                if (AURA_DEBUG_LOGGING) console.log("Tint background: Sent UPDATE_THEME messages to", messagesSent, "tabs");
            } catch (error) {
                console.error("Tint background: Error sending messages:", error);
            }
        }
    } catch (error) {
        console.error("Tint background: Error writing to storage:", error);
    }
}

// Sync theme data from App Group to storage immediately on extension load
syncThemeFromAppGroup();

// Listen for messages from content scripts requesting theme updates
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === "checkThemeUpdate") {
        if (AURA_DEBUG_LOGGING) console.log("Tint background: Received checkThemeUpdate request from content script");
        
        let responseSent = false;
        
        const timeout = setTimeout(() => {
            if (!responseSent) {
                responseSent = true;
                console.error("Tint background: Sync timeout - sending error response");
                sendResponse({ success: false, error: "Sync timeout" });
            }
        }, 5000);
        
        syncThemeFromAppGroup().then((success) => {
            clearTimeout(timeout);
            if (!responseSent) {
                responseSent = true;
                if (AURA_DEBUG_LOGGING) console.log("Tint background: Sync complete, sending response");
                // The app's settings themselves: the page applies them and
                // rewrites the stored copy, so a stale copy can't stick.
                sendResponse({ success: !!success, themeData: (success && typeof success === 'object') ? success : null });
            }
        }).catch((error) => {
            clearTimeout(timeout);
            if (!responseSent) {
                responseSent = true;
                console.error("Tint background: Error in checkThemeUpdate:", error);
                sendResponse({ success: false, error: error.message });
            }
        });
        
        return true;
    }
    
    return false;
});

// Periodic sync with debouncing
setInterval(() => {
    const now = Date.now();
    if (now - lastSyncTime < MIN_SYNC_INTERVAL) {
        if (AURA_DEBUG_LOGGING) console.log("Tint background: Skipping sync (only " + (now - lastSyncTime) + "ms since last)");
        return;
    }
    
    lastSyncTime = now;
    if (AURA_DEBUG_LOGGING) console.log("Tint background: Running periodic sync");
    
    syncThemeFromAppGroup().catch(error => {
        console.error("Tint background: Error in periodic sync:", error);
    });
}, 5000);
