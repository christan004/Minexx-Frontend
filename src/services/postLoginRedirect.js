// Remembers the page a signed-out visitor opened (for example a link in a
// notification email) so they land on it after signing in.
const KEY = 'postLoginRedirect';

function isSafe(path) {
    return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') &&
        path !== '/' && !/^\/(login|forgot-password|kyc-login)(\/|\?|$)/.test(path);
}

export function rememberRedirect(path) {
    if (isSafe(path)) sessionStorage.setItem(KEY, path);
}

export function peekRedirect(fallback) {
    const path = sessionStorage.getItem(KEY);
    return isSafe(path) ? path : fallback;
}

export function clearRedirect() {
    sessionStorage.removeItem(KEY);
}
