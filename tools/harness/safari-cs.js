// Safari's computed style, as far as the engine sees it (Session 15,
// CG-1b): custom properties readable by name, not listed in cs.length /
// cs[i]. Init script, before any other.
(function () {
    var g = window.getComputedStyle;
    window.getComputedStyle = function (el, ps) {
        var cs = g.call(window, el, ps);
        return new Proxy(cs, { get: function (t, k) {
            if (k === 'length' || (typeof k === 'string' && /^\d+$/.test(k))) {
                var names = [];
                for (var i = 0; i < t.length; i++) if (t[i].indexOf('--') !== 0) names.push(t[i]);
                return k === 'length' ? names.length : names[+k];
            }
            var v = t[k];
            return typeof v === 'function' ? v.bind(t) : v;
        } });
    };
})();
