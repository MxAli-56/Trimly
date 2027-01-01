import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useOwnerStyle } from '../Profile/profileStyles';
import { Header, Pager, SalonChoice, Button } from './HubUI';
import { Panel } from '../../../components/Owner/OwnerSheet';
import { initialsOf } from '../../../utils/salonMap';
import useFeedbackAlert from '../../../hooks/useFeedbackAlert';
import { reviewDate } from '../../../services/reviewService';
import { toast } from '../../../utils/toast';

const FILTERS = ['All', 'Replied', 'Unreplied'];

// Why reviews cannot be shown: the salon a feedback alert named, where no other salon is offered in its place, or
// an account that is not an owner any more.
const PENDING = {
  unavailable: { title: 'Feedback not available', action: 'Check again',
    text: "This salon's feedback is not available on your account right now." },
  noAccess: { title: 'Reviews not available', action: 'Go back',
    text: 'Your account cannot open salon reviews right now.' },
  failed: { title: "Couldn't open this feedback", action: 'Try again',
    text: 'We could not check your salons. Check your connection and try again.' },
};

const LOOKUP = {
  looking: () => 'Looking for the related review...',
  here: () => 'A related review is highlighted in the list.',
  found: page => 'A related review is on page ' + page + '.',
  missing: () => 'We could not locate the related review in the recent reviews we checked.',
  failed: () => 'We could not finish looking for the related review.',
};

function OwnerReviewsScreen({ navigation, route }) {
  const { salon, page: list, alert, pending } = useFeedbackAlert(navigation, route);
  const { reviews, stats, page, pages, change, reload, loading, error } = list;
  const checking = pending?.phase === 'checking';
  return (
    <ReviewContent key={salon.branchId} salon={salon} stats={stats} reviews={reviews} page={page}
      loading={checking || (!pending && (salon.loading || loading))} error={salon.error || error}
      alert={alert} notice={checking ? null : PENDING[pending?.phase]} onNotice={pending?.retry ?? (() => navigation.goBack())}
      onBack={() => navigation.goBack()} onRetry={salon.error ? salon.load : reload}
      onRefresh={reload} pager={<Pager page={page} pages={pages} change={change} />} />
  );
}

const ReviewContent = ({
  salon, stats, pager, page = 1,
  reviews = [],
  loading = false,
  error = null,
  onBack,
  onRetry,
  onRefresh,
  onReply,
  replying = false,
  alert = null,
  notice = null,
  onNotice,
}) => {
  const { s, c } = useOwnerStyle();
  const list = useRef(null);
  const [activeFilter, setActiveFilter] = useState('All');
  const [selectedReview, setSelectedReview] = useState(null);
  const [replyText, setReplyText] = useState('');

  const filteredReviews = useMemo(() => {
    if (activeFilter === 'Replied') {
      return reviews.filter((review) => Boolean(review.ownerReply));
    }

    if (activeFilter === 'Unreplied') {
      return reviews.filter((review) => !review.ownerReply);
    }

    return reviews;
  }, [reviews, activeFilter]);

  // The server calculates ratings across all pages.
  const averageRating = Number.isFinite(stats?.averageRating) && stats.totalRatings > 0
    ? Number(stats.averageRating.toFixed(2)) : null;

  const openReply = (review) => {
    setSelectedReview(review);
    setReplyText(review.ownerReply || '');
  };

  const closeReply = () => {
    if (replying) return;

    setSelectedReview(null);
    setReplyText('');
  };

  const submitReply = () => {
    if (!selectedReview || !replyText.trim() || replying) return;

    if (!onReply) {
      toast.info('Review replies are coming soon.');
      return;
    }

    onReply(selectedReview, replyText.trim());
  };

  // Plain elements, so the alert scrolls with the list and never crowds a small screen or large text.
  const renderAlert = () => {
    const marked = filteredReviews.findIndex((review) => review._id === alert.reviewId);
    return (
      <View style={[s.paper, { padding: 15, marginBottom: 16, gap: 10, borderColor: c.bronze }]}>
        <View style={s.row}>
          <Ionicons name="chatbubble-ellipses-outline" size={22} color={c.bronze} style={s.center} />
          <View style={s.flex}>
            {!!alert.salonName && <Text style={s.sub}>{alert.salonName}</Text>}
            <Text style={s.text} accessibilityRole="header">Recent feedback needs attention</Text>
          </View>
          <TouchableOpacity style={[s.center, { minWidth: 44, minHeight: 44 }]} onPress={alert.dismiss}
            accessibilityRole="button" accessibilityLabel="Dismiss this alert">
            <Ionicons name="close" size={20} color={c.muted} />
          </TouchableOpacity>
        </View>
        <Text style={s.sub}>
          We've noticed a change in recent customer feedback for this salon. Review the latest feedback to see where you can improve.
        </Text>
        {!!alert.status && (
          <Text style={s.sub} accessibilityLiveRegion="polite">{LOOKUP[alert.status](alert.page)}</Text>
        )}
        {alert.status === 'here' && marked >= 0 && (
          <TouchableOpacity style={s.button} accessibilityRole="button"
            onPress={() => list.current?.scrollToIndex({ index: marked, viewPosition: 0.2 })}>
            <Text style={s.buttonText}>Go to the review</Text>
          </TouchableOpacity>
        )}
        {alert.status === 'failed' && (
          <TouchableOpacity style={s.button} accessibilityRole="button" onPress={alert.retry}>
            <Text style={s.buttonText}>Try again</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const renderReview = ({ item }) => {
    const marked = !!alert?.reviewId && item._id === alert.reviewId;
    const customerName =
      item.customerName || item.customer?.name || 'Customer';

    const ownerReply = item.ownerReply;

    return <View style={[s.paper, { gap: 13, padding: 16, marginBottom: 16 }, marked && { borderColor: c.bronze, borderWidth: 2 }]}>
      {marked && <Text style={[s.text, { color: c.bronze }]}>One of the recent reviews</Text>}
      <View style={s.row}>
        <View style={[s.badge, { width: 46, height: 46, borderWidth: 1 }]}>
          <Text style={[s.initials, { fontSize: 17 }]}>{initialsOf(customerName)}</Text>
        </View>
        <View style={s.flex}>
          <Text style={[s.text, { fontSize: 18 }]}>{customerName}</Text>
          <Text style={s.sub}>{reviewDate(item.createdAt)}</Text>
        </View>
        <Ionicons name="star" size={22} color={c.bronze} />
        <Text style={s.text}>{Number.isFinite(item.rating) ? item.rating.toFixed(1) : '–'}</Text>
      </View>
      <Text style={[s.line, s.sub, { color: c.text, lineHeight: 23 }]}>{item.comment || item.review || 'No written comment.'}</Text>
      {!!onReply && <>
        <Text style={s.sub}>{ownerReply || 'No response yet'}</Text>
        <Button outline title={ownerReply ? 'Edit response' : 'Reply to review'} onPress={() => openReply(item)} />
      </>}
    </View>;
  };

  return <SafeAreaView style={s.root} edges={['top']}>
    <Header title="Customer reviews" back={onBack} />
    <View style={s.page}>
      {!!salon.salons.length && <View style={{ padding: 16, paddingBottom: 0 }}>
        <SalonChoice salons={salon.salons} activeId={salon.branchId} select={salon.select} allowReselect />
      </View>}
      {notice ? (
        <View style={[s.center, s.flex, { padding: 20, gap: 14 }]} accessibilityLiveRegion="polite">
          <Ionicons name="chatbubble-ellipses-outline" size={36} color={c.muted} />
          <Text style={s.heading}>{notice.title}</Text>
          <Text style={s.sub}>{notice.text}</Text>
          <TouchableOpacity style={s.button} accessibilityRole="button" onPress={onNotice}>
            <Text style={s.buttonText}>{notice.action}</Text>
          </TouchableOpacity>
        </View>
      ) : !salon.branchId && !loading && !error ? (
        <View style={[s.center, s.flex, { padding: 20, gap: 14 }]}>
          <Text style={s.sub}>{salon.salons.length
            ? 'Select a salon to read its feedback.' : 'No approved salon available.'}</Text>
          <TouchableOpacity style={s.button} onPress={() => salon.load()}>
            <Text style={s.buttonText}>Refresh salons</Text>
          </TouchableOpacity>
        </View>
      ) : loading && reviews.length === 0 ? (
        <View style={[s.center, s.flex, { padding: 20, gap: 14 }]}>
          <ActivityIndicator size="large" color={c.bronze} />
          <Text style={s.sub}>Loading reviews...</Text>
        </View>
      ) : error && reviews.length === 0 ? (
        <View style={[s.center, s.flex, { padding: 20, gap: 14 }]}>
          <Ionicons
            name="alert-circle-outline"
            size={36}
            color={c.danger}
          />
          <Text style={s.heading}>Couldn't load reviews</Text>
          <Text style={s.sub}>{error}</Text>
          <TouchableOpacity style={s.button} onPress={onRetry}>
            <Text style={s.buttonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <FlatList
            key={page}
            ref={list}
            onScrollToIndexFailed={() => list.current?.scrollToEnd()}
            data={filteredReviews}
            ListFooterComponent={pager}
            keyExtractor={(item, index) =>
              String(item._id || item.id || index)
            }
            renderItem={renderReview}
            contentContainerStyle={{ padding: 16, paddingBottom: 42 }}
            showsVerticalScrollIndicator={false}
            refreshing={loading}
            onRefresh={onRefresh}
            ListHeaderComponent={
              <>
                {!!alert && renderAlert()}
                <View style={[s.dark, s.row, { padding: 17, gap: 16 }]}>
                  <View style={[s.center, { gap: 5, flex: 1 }]}>
                    <View style={s.row}>
                      <Text style={[s.heading, s.light, { fontSize: 34 }]}>{averageRating ?? '–'}</Text>
                      <Ionicons name="star" color={c.gold} size={24} />
                    </View>
                    <Text style={[s.sub, s.light]}>{stats?.totalRatings ?? '–'} {stats?.totalRatings === 1 ? 'review' : 'reviews'}</Text>
                  </View>
                  <View style={[s.split, { backgroundColor: c.glassRule }]} />
                  <View style={{ flex: 1.3, gap: 6 }}>
                    <Text style={[s.text, s.light]}>Customer feedback</Text>
                    <Text style={[s.sub, { color: c.glassMuted }]}>Across all pages</Text>
                  </View>
                </View>

                {!!onReply && <View style={s.row}>
                  {FILTERS.map((filter) => {
                    const active = activeFilter === filter;

                    return (
                      <TouchableOpacity
                        key={filter}
                        onPress={() => setActiveFilter(filter)}
                        style={[
                          s.button,
                          active && s.selectedSalon,
                        ]}
                      >
                        <Text
                          style={[
                            s.buttonText,
                            active && s.light,
                          ]}
                        >
                          {filter}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>}

                <Text style={[s.heading, { marginVertical: 18 }]}>
                  {activeFilter === 'All'
                    ? 'All reviews'
                    : `${activeFilter} reviews`}
                </Text>
              </>
            }
            ListEmptyComponent={
              <View style={[s.paper, s.center, { padding: 20, gap: 10 }]}>
                <Ionicons
                  name="chatbubbles-outline"
                  size={34}
                  color={c.muted}
                />
                <Text style={s.text}>No reviews found</Text>
                <Text style={s.sub}>
                  {reviews.length === 0
                    ? 'Customer reviews will appear here when available.'
                    : 'There are no reviews in this category.'}
                </Text>
              </View>
            }
          />
        </>
      )}

    </View>
    {!!onReply && !!selectedReview && <Panel title="Your response" busy={replying} onClose={closeReply}>
      <Text style={s.text}>Reply to {selectedReview.customerName || selectedReview.customer?.name || 'customer'}</Text>
      <TextInput value={replyText} onChangeText={setReplyText} placeholder="Write a thoughtful response..."
        placeholderTextColor={c.muted} multiline maxLength={1000} style={s.field} editable={!replying} />
      <Text style={s.sub}>{replyText.length}/1000</Text>
      <Button title="Submit response" disabled={!replyText.trim() || replying} onPress={submitReply} />
    </Panel>}
  </SafeAreaView>;
};

export default OwnerReviewsScreen;
