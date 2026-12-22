import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FaCheck,
  FaComment,
  FaCopy,
  FaEnvelope,
  FaExclamationTriangle,
  FaGithub,
  FaHeart,
  FaInstagram,
  FaLinkedin,
  FaMapMarkerAlt,
  FaPaperPlane,
  FaRegHeart
} from 'react-icons/fa';
import {
  subscribeComments,
  addComment,
  toggleCommentLike,
  isCommentLikePending,
  getLikedCommentIds
} from '../services/commentsService';
import { subscribeSiteSettings, DEFAULT_SITE_SETTINGS } from '../services/settingsService';
import { copyTextToClipboard } from '../utils/clipboard';
import { refreshScrollMotion } from '../lib/scrollMotion';

const COMMENTS_PAGE_SIZE = 4;

function getInitials(name = '') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatWibDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const formatted = date.toLocaleString('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    return `${formatted.replace(',', '')} WIB`;
  } catch {
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
}

const CommentSkeleton = () => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading comments">
    {[0, 1, 2].map((idx) => (
      <div
        key={idx}
        className="rounded-2xl bg-[#070d1f] border border-white/10 p-4 animate-pulse space-y-2.5"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-slate-800" />
          <div className="space-y-1.5 flex-1">
            <div className="h-3.5 w-28 rounded bg-slate-800" />
            <div className="h-2.5 w-36 rounded bg-slate-800/70" />
          </div>
        </div>
        <div className="h-3 w-full rounded bg-slate-800/80" />
        <div className="h-3 w-3/4 rounded bg-slate-800/60" />
      </div>
    ))}
  </div>
);

const Contact = () => {
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Realtime comments state
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(COMMENTS_PAGE_SIZE);
  const [likedIds, setLikedIds] = useState(() => getLikedCommentIds());
  const [optimisticLikes, setOptimisticLikes] = useState({});

  // Leave a Comment form state
  const [commentForm, setCommentForm] = useState({ name: '', message: '', honeypot: '' });
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentFeedback, setCommentFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    const unsubSettings = subscribeSiteSettings((next) => setSettings(next));
    const unsubComments = subscribeComments({
      includeHidden: false,
      onUpdate: (list) => {
        setComments(list);
        setCommentsLoading(false);
      },
      onError: () => {
        setCommentsLoading(false);
      }
    });
    const handleStorageSync = (e) => {
      if (!e.key || e.key === 'portfolio_liked_comments_v1') {
        setLikedIds(getLikedCommentIds());
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => {
      unsubSettings();
      unsubComments();
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  useEffect(() => {
    refreshScrollMotion();
  }, [visibleCount, comments.length]);

  const handleCopyEmail = async () => {
    const copied = await copyTextToClipboard(settings.email);
    if (copied) {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    }
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    setCommentFeedback({ type: '', text: '' });
    setSubmittingComment(true);

    try {
      const created = await addComment(commentForm);
      setCommentForm({ name: '', message: '', honeypot: '' });
      if (created.flaggedForModeration) {
        setCommentFeedback({
          type: 'info',
          text: 'Your note was placed in moderation review before appearing publicly.'
        });
      } else {
        setCommentFeedback({
          type: 'success',
          text: 'Comment published. Thank you for leaving a note.'
        });
      }
    } catch (err) {
      setCommentFeedback({
        type: 'error',
        text: err?.message || 'Unable to post your comment right now.'
      });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleToggleLike = (comment) => {
    const displayedLikes =
      typeof optimisticLikes[comment.id] === 'number'
        ? optimisticLikes[comment.id]
        : comment.likes;

    const res = toggleCommentLike(comment.id, displayedLikes, {
      onRollback: ({ liked, likes }) => {
        setLikedIds((prev) => {
          const next = new Set(prev);
          if (liked) next.add(comment.id);
          else next.delete(comment.id);
          return next;
        });
        setOptimisticLikes((prev) => {
          const copy = { ...prev };
          copy[comment.id] = likes;
          return copy;
        });
      }
    });

    setLikedIds((prev) => {
      const next = new Set(prev);
      if (res.liked) next.add(comment.id);
      else next.delete(comment.id);
      return next;
    });

    setOptimisticLikes((prev) => ({
      ...prev,
      [comment.id]: res.likes
    }));

    Promise.resolve(res.syncPromise).finally(() => {
      if (isCommentLikePending(comment.id)) return;
      setOptimisticLikes((prev) => {
        if (!(comment.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[comment.id];
        return copy;
      });
    });
  };

  const connectCards = [
    {
      name: 'GitHub',
      handle: '@nadhil13',
      detail: 'Public repositories & code',
      href: settings.github,
      icon: FaGithub
    },
    {
      name: 'LinkedIn',
      handle: '/in/muhammadnadhilarsy',
      detail: 'Experience & internship profile',
      href: settings.linkedin,
      icon: FaLinkedin
    },
    {
      name: 'Instagram',
      handle: settings.instagramHandle || '@_ndlasy',
      detail: 'Personal updates',
      href: settings.instagram,
      icon: FaInstagram
    },
    {
      name: 'Email',
      handle: settings.email,
      detail: 'Direct contact for opportunities',
      href: `mailto:${settings.email}`,
      icon: FaEnvelope
    }
  ];

  const displayedComments = comments.slice(0, visibleCount);

  return (
    <section id="get-in-touch" className="relative py-16 sm:py-20 px-4 sm:px-6 lg:px-8 scroll-mt-24">
      <div className="max-w-7xl mx-auto space-y-12">
        {/* Heading */}
        <div data-scroll-reveal="section" className="text-center max-w-3xl mx-auto space-y-3">
          <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold font-moderniz text-white">
            GET IN <span className="text-[#00ffdc]">TOUCH</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
            {settings.availability}
          </p>
        </div>

        {/* Balanced 2-Column Layout: Direct Contact & Connect (Left) | Comments & Guestbook (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* LEFT COLUMN: Direct Contact + Uniform Dark Navy Connect With Me */}
          <div data-scroll-reveal="panel" className="lg:col-span-5 space-y-6 min-w-0">
            <div className="rounded-3xl bg-[#0b1124]/95 border border-cyan-400/25 p-6 sm:p-7 space-y-5 shadow-xl">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
                    Direct Channels
                  </p>
                  <h3 className="text-lg font-bold text-white mt-0.5" data-no-reveal="true">
                    Reach Out Directly
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-[11px] font-cascadia font-semibold text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  2027 Intern
                </span>
              </div>

              {/* Copyable primary email */}
              <div className="rounded-2xl bg-[#070d1f] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="block font-cascadia text-[11px] uppercase tracking-wider text-slate-400">
                    Primary Email
                  </span>
                  <a
                    href={`mailto:${settings.email}`}
                    className="text-sm font-semibold text-[#00ffdc] hover:text-cyan-200 break-all"
                  >
                    {settings.email}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-[#141f3d] border border-cyan-400/35 text-xs font-semibold text-white hover:border-[#00ffdc] transition-colors flex-shrink-0"
                >
                  {copiedEmail ? (
                    <>
                      <FaCheck className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                      <span className="text-emerald-300">Copied</span>
                    </>
                  ) : (
                    <>
                      <FaCopy className="w-3 h-3 text-[#00ffdc]" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-200">
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/10">
                  <FaMapMarkerAlt className="w-3.5 h-3.5 text-[#00ffdc]" aria-hidden="true" />
                  <span>{settings.location}</span>
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-[#070d1f] border border-white/10 font-cascadia text-slate-300">
                  {settings.education}
                </span>
              </div>
            </div>

            {/* Connect With Me: Uniform dark navy cards with cyan icon accents ONLY */}
            <div className="rounded-3xl bg-[#0b1124]/95 border border-white/10 p-6 sm:p-7 space-y-4 shadow-xl">
              <div>
                <p className="font-cascadia text-[11px] uppercase tracking-wider text-[#00ffdc]">
                  Profiles
                </p>
                <h3 className="text-lg font-bold text-white mt-0.5" data-no-reveal="true">
                  Connect With Me
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {connectCards.map((item) => {
                  const Icon = item.icon;
                  const isExternal = item.href.startsWith('http');
                  return (
                    <a
                      key={item.name}
                      href={item.href}
                      target={isExternal ? '_blank' : undefined}
                      rel={isExternal ? 'noopener noreferrer' : undefined}
                      className="group flex items-start gap-3 p-4 rounded-2xl bg-[#070d1f] border border-white/10 hover:border-[#00ffdc]/55 hover:bg-[#0c1630] transition-all min-w-0"
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#101c3a] border border-cyan-400/30 flex items-center justify-center flex-shrink-0 group-hover:border-[#00ffdc]">
                        <Icon className="w-4 h-4 text-[#00ffdc]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-white group-hover:text-[#00ffdc] transition-colors">
                          {item.name}
                        </span>
                        <span className="block font-cascadia text-[11px] text-cyan-200 truncate mt-0.5">
                          {item.handle}
                        </span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">
                          {item.detail}
                        </span>
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Leave a Comment + Realtime Firestore Comments */}
          <div data-scroll-reveal="panel" className="lg:col-span-7 rounded-3xl bg-[#0b1124]/95 border border-white/10 p-6 sm:p-7 space-y-6 shadow-xl min-w-0">
            {/* Leave a Comment Form */}
            <div className="space-y-4 pb-6 border-b border-white/10">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#101c3a] border border-cyan-400/30 flex items-center justify-center">
                    <FaComment className="w-4 h-4 text-[#00ffdc]" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white" data-no-reveal="true">
                      Leave a Comment
                    </h3>
                    <p className="text-xs text-slate-300">
                      Share quick feedback or say hello. Spam is automatically filtered.
                    </p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleCommentSubmit} className="space-y-3.5">
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="comment-hp">Website</label>
                  <input
                    id="comment-hp"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={commentForm.honeypot}
                    onChange={(e) => setCommentForm((p) => ({ ...p, honeypot: e.target.value }))}
                  />
                </div>

                <div>
                  <label
                    htmlFor="comment-name"
                    className="block font-cascadia text-xs font-semibold text-slate-200 mb-1"
                  >
                    Name
                  </label>
                  <input
                    id="comment-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    maxLength={60}
                    placeholder="Your name"
                    value={commentForm.name}
                    onChange={(e) => setCommentForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="comment-message"
                      className="block font-cascadia text-xs font-semibold text-slate-200"
                    >
                      Comment
                    </label>
                    <span className="font-cascadia text-[11px] text-slate-400">
                      {commentForm.message.length}/500
                    </span>
                  </div>
                  <textarea
                    id="comment-message"
                    name="message"
                    rows={3}
                    maxLength={500}
                    placeholder="Write a note or feedback..."
                    value={commentForm.message}
                    onChange={(e) => setCommentForm((p) => ({ ...p, message: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25 resize-y"
                    required
                  />
                </div>

                {commentFeedback.text && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                      commentFeedback.type === 'error'
                        ? 'bg-red-500/15 border-red-400/40 text-red-200'
                        : commentFeedback.type === 'info'
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    }`}
                  >
                    {commentFeedback.type === 'error' ? (
                      <FaExclamationTriangle className="flex-shrink-0" aria-hidden="true" />
                    ) : (
                      <FaCheck className="flex-shrink-0" aria-hidden="true" />
                    )}
                    <span>{commentFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submittingComment ||
                    commentForm.name.trim().length < 2 ||
                    commentForm.message.trim().length < 3
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs sm:text-sm hover:bg-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <FaPaperPlane className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{submittingComment ? 'Posting...' : 'Post Comment'}</span>
                </button>
              </form>
            </div>

            {/* Realtime Comments List */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-cascadia text-xs font-bold uppercase tracking-wider text-cyan-200">
                  Public Comments
                </h4>
                {!commentsLoading && (
                  <span className="font-cascadia text-xs text-slate-300 tabular-nums">
                    {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
                  </span>
                )}
              </div>

              {commentsLoading ? (
                <CommentSkeleton />
              ) : comments.length === 0 ? (
                <div className="rounded-2xl bg-[#070d1f] border border-white/10 p-6 text-center text-sm text-slate-300">
                  No public comments yet. Be the first to leave a note above.
                </div>
              ) : (
                <div className="space-y-3">
                  <AnimatePresence initial={false}>
                    {displayedComments.map((comment) => {
                      const isLiked = likedIds.has(comment.id);
                      const displayedLikes =
                        typeof optimisticLikes[comment.id] === 'number'
                          ? optimisticLikes[comment.id]
                          : comment.likes;
                      return (
                        <motion.article
                          key={comment.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                          className="rounded-2xl bg-[#070d1f] border border-white/10 p-4 space-y-2.5 min-w-0 overflow-hidden"
                        >
                          <div className="flex items-start justify-between gap-3 min-w-0">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                aria-hidden="true"
                                className="w-9 h-9 rounded-full bg-[#101c3a] border border-cyan-400/35 flex items-center justify-center font-cascadia text-xs font-bold text-[#00ffdc] flex-shrink-0"
                              >
                                {getInitials(comment.name)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">
                                  {comment.name}
                                </p>
                                <p className="font-cascadia text-[11px] text-slate-400">
                                  {formatWibDate(comment.timestamp)}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleLike(comment)}
                              aria-pressed={isLiked}
                              aria-label={isLiked ? `Unlike comment by ${comment.name}` : `Like comment by ${comment.name}`}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border text-xs font-cascadia font-semibold transition-colors flex-shrink-0 ${
                                isLiked
                                  ? 'bg-[#00ffdc]/15 border-[#00ffdc]/60 text-[#00ffdc]'
                                  : 'bg-[#0e1733] border-white/15 text-slate-300 hover:border-cyan-400/45 hover:text-white'
                              }`}
                            >
                              {isLiked ? (
                                <FaHeart className="w-3 h-3 text-[#00ffdc]" aria-hidden="true" />
                              ) : (
                                <FaRegHeart className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span className="tabular-nums">{displayedLikes}</span>
                            </button>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            {comment.message}
                          </p>
                        </motion.article>
                      );
                    })}
                  </AnimatePresence>

                  {comments.length > COMMENTS_PAGE_SIZE && (
                    <div className="pt-1 flex justify-center">
                      {visibleCount < comments.length ? (
                        <button
                          type="button"
                          onClick={() => setVisibleCount((prev) => prev + COMMENTS_PAGE_SIZE)}
                          className="px-4 py-2 min-h-[38px] rounded-xl bg-[#101c3a] border border-cyan-400/30 text-xs font-semibold text-cyan-100 hover:border-[#00ffdc] hover:text-[#00ffdc] transition-colors"
                        >
                          Show More Comments ({comments.length - visibleCount} remaining)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setVisibleCount(COMMENTS_PAGE_SIZE)}
                          className="px-4 py-2 min-h-[38px] rounded-xl bg-[#070d1f] border border-white/15 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
                        >
                          Show Fewer Comments
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Contact;
