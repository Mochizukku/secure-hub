<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

/**
 * @property int $id
 * @property string $name
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property array<string, mixed>|null $preferences
 * @property string|null $remember_token
 * @property Carbon|null $archived_at
 * @property string|null $extension_token
 * @property string|null $google_id
 * @property string|null $oauth_exchange_code
 * @property Carbon|null $oauth_exchange_expires_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property Subscription|null $subscription
 */
#[Fillable([
    'name',
    'email',
    'email_verified_at',
    'password',
    'preferences',
    'archived_at',
    'extension_token',
    'google_id',
    'oauth_exchange_code',
    'oauth_exchange_expires_at',
])]
#[Hidden([
    'password',
    'remember_token',
    'extension_token',
    'oauth_exchange_code',
    'oauth_exchange_expires_at',
])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'preferences' => 'array',
            'archived_at' => 'datetime',
            'oauth_exchange_expires_at' => 'datetime',
        ];
    }

    /**
     * Check if the user account is archived.
     */
    public function isArchived(): bool
    {
        return $this->archived_at !== null;
    }

    /**
     * Get a specific preference value with a default fallback.
     */
    public function preference(string $key, mixed $default = null): mixed
    {
        return data_get($this->preferences, $key, $default);
    }

    /**
     * First letter of the user's name, shown as the account icon.
     */
    public function initials(): string
    {
        $initials = Str::initials($this->name, true);

        return Str::substr($initials, 0, 1);
    }

    /** @return HasMany<Integration, $this> */
    public function integrations(): HasMany
    {
        return $this->hasMany(Integration::class);
    }

    /** @return HasMany<LoginEvent, $this> */
    public function loginEvents(): HasMany
    {
        return $this->hasMany(LoginEvent::class);
    }

    /** @return HasMany<Device, $this> */
    public function devices(): HasMany
    {
        return $this->hasMany(Device::class);
    }

    /**
     * @return HasOne<Subscription, User>
     *
     * @phpstan-return HasOne<Subscription, $this>
     */
    public function subscription(): HasOne
    {
        return $this->hasOne(Subscription::class);
    }

    /**
     * The current plan slug. Defaults to 'free' if no subscription exists.
     */
    public function currentPlan(): string
    {
        return $this->subscription->plan ?? 'free';
    }

    /**
     * Maximum number of integrations for the user's current plan.
     * Returns null for unlimited plans.
     */
    public function planLimit(): ?int
    {
        return config('stripe.limits.'.$this->currentPlan());
    }
}
