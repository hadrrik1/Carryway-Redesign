import { useMemo } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  MessageSquare,
  Package,
  ShieldCheck,
  Star,
} from 'lucide-react';
import {
  formatTimestamp,
  isIdDateExpired,
  PublicProfile,
  Review,
  timestampToMillis,
} from '../types/models';
import { Avatar } from './Avatar';

interface UserProfileViewProps {
  userProfile: PublicProfile;
  allProfiles: PublicProfile[];
  reviews: Review[];
  currentUserId: string;
  onBack: () => void;
  onViewUserProfile: (uid: string) => void;
  onMessageUser?: (target: { uid: string; displayName: string; avatarUrl: string }) => void;
}

export function UserProfileView({
  userProfile,
  allProfiles,
  reviews,
  currentUserId,
  onBack,
  onViewUserProfile,
  onMessageUser,
}: UserProfileViewProps) {
  const userReviews = useMemo(
    () =>
      reviews
        .filter((r) => r.revieweeId === userProfile.uid)
        .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt)),
    [reviews, userProfile.uid],
  );

  const profilesByUid = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const p of allProfiles) {
      map.set(p.uid, p);
    }
    return map;
  }, [allProfiles]);

  const computedRatingAvg = useMemo(() => {
    if (userReviews.length > 0) {
      const sum = userReviews.reduce((acc, r) => acc + r.rating, 0);
      return sum / userReviews.length;
    }
    return userProfile.ratingAvg || 0;
  }, [userReviews, userProfile.ratingAvg]);

  const displayedReviewCount =
    userReviews.length > 0 ? userReviews.length : userProfile.reviewCount || 0;

  const ratingBreakdown = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of userReviews) {
      const star = Math.max(1, Math.min(5, Math.round(r.rating)));
      counts[star] = (counts[star] || 0) + 1;
    }
    return counts;
  }, [userReviews]);

  const verified =
    userProfile.verificationStatus === 'verified' && !isIdDateExpired(userProfile.idExpiryDate);
  const isSelf = userProfile.uid === currentUserId;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {!isSelf && onMessageUser && (
          <button
            type="button"
            onClick={() =>
              onMessageUser({
                uid: userProfile.uid,
                displayName: userProfile.displayName,
                avatarUrl: userProfile.avatarUrl,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            Message {userProfile.displayName.split(' ')[0]}
          </button>
        )}
      </div>

      {/* Profile Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <Avatar src={userProfile.avatarUrl} name={userProfile.displayName} size="lg" />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold text-slate-900 truncate">
                {userProfile.displayName}
              </h1>
              {verified && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified ID
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-sm text-slate-600">
              {userProfile.homeCity && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  {userProfile.homeCity}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                <span className="font-mono font-semibold text-slate-900">
                  {displayedReviewCount > 0 ? computedRatingAvg.toFixed(2) : 'New'}
                </span>
                <span className="text-slate-500">
                  ({displayedReviewCount} {displayedReviewCount === 1 ? 'review' : 'reviews'})
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Package className="w-4 h-4 text-slate-400" />
                <span className="font-mono tabular-nums text-slate-900">
                  {userProfile.completedDeliveries || 0}
                </span>{' '}
                completed {userProfile.completedDeliveries === 1 ? 'delivery' : 'deliveries'}
              </span>
            </div>

            {userProfile.bio && (
              <p className="text-sm text-slate-600 mt-3 leading-relaxed">{userProfile.bio}</p>
            )}
          </div>
        </div>
      </div>

      {/* Ratings Summary & Reviews */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Rating Breakdown */}
        <div className="md:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
          <h2 className="font-display text-base font-bold text-slate-900">Rating Overview</h2>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
              {displayedReviewCount > 0 ? computedRatingAvg.toFixed(2) : '—'}
            </span>
            <span className="text-xs text-slate-500">out of 5.0</span>
          </div>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-4 h-4 ${
                  displayedReviewCount > 0 && star <= Math.round(computedRatingAvg)
                    ? 'text-amber-500 fill-amber-500'
                    : 'text-slate-200'
                }`}
              />
            ))}
          </div>

          {userReviews.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = ratingBreakdown[star] || 0;
                const pct = userReviews.length > 0 ? (count / userReviews.length) * 100 : 0;
                return (
                  <div key={star} className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-slate-600 w-4">{star}★</span>
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-400 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-slate-500 w-6 text-right">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-500">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Reviews are only submitted by senders and travelers after completing a verified
              delivery.
            </span>
          </div>
        </div>

        {/* Reviews List */}
        <div className="md:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Reviews from Others ({userReviews.length})
          </h2>

          {userReviews.length === 0 ? (
            <div className="py-10 text-center">
              <Star className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-900">No written reviews yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Reviews from senders and travelers will appear here after completed jobs.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {userReviews.map((rev) => {
                const reviewerProfile = profilesByUid.get(rev.reviewerId);
                return (
                  <div key={rev.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onViewUserProfile(rev.reviewerId)}
                        className="flex items-center gap-2.5 text-left group"
                      >
                        <Avatar
                          src={reviewerProfile?.avatarUrl || ''}
                          name={rev.reviewerName}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                            {rev.reviewerName}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="capitalize">Reviewed as {rev.roleReviewed}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatTimestamp(rev.createdAt)}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-mono font-semibold text-amber-800 shrink-0">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                        {rev.rating}.0
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed pl-10">{rev.comment}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
