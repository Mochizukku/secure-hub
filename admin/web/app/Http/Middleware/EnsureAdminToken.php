<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Runs after EnsureAdmin on the routes that skip CSRF checks. Rejects requests
 * signed in by the web session, which a forged cross-site request could carry.
 */
class EnsureAdminToken
{
    public function handle(Request $request, Closure $next): Response
    {
        // The sanctum guard prefers the session, so a session plus a bearer
        // header does not count as a token here.
        if (! Auth::guard('sanctum')->user()?->currentAccessToken() instanceof PersonalAccessToken) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        return $next($request);
    }
}
