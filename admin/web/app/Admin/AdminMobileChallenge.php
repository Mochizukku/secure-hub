<?php

namespace App\Admin;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;

/**
 * Sessionless counterpart of the web "pending sign-in": an encrypted, expiring
 * proof that the password step passed. It grants nothing without the emailed code.
 */
class AdminMobileChallenge
{
    private const PURPOSE = 'admin-mobile-otp';

    private const TTL_MINUTES = 35;

    /**
     * Pass the previous expiry on resend so a challenge cannot be renewed forever.
     */
    public function create(int $userId, int $otpId, string $deviceName, ?int $expires = null): string
    {
        return Crypt::encryptString(json_encode([
            'purpose' => self::PURPOSE,
            'user_id' => $userId,
            'otp_id' => $otpId,
            'device_name' => $deviceName,
            'expires' => $expires ?? now()->addMinutes(self::TTL_MINUTES)->getTimestamp(),
        ], JSON_THROW_ON_ERROR));
    }

    /**
     * @return array{user_id: int, otp_id: int, device_name: string, expires: int}|null
     */
    public function read(string $challenge): ?array
    {
        try {
            $data = json_decode(Crypt::decryptString($challenge), true);
        } catch (DecryptException) {
            return null;
        }

        if (! is_array($data) || ($data['purpose'] ?? null) !== self::PURPOSE || $data['expires'] <= now()->getTimestamp()) {
            return null;
        }

        return [
            'user_id' => (int) $data['user_id'],
            'otp_id' => (int) $data['otp_id'],
            'device_name' => (string) $data['device_name'],
            'expires' => (int) $data['expires'],
        ];
    }
}
