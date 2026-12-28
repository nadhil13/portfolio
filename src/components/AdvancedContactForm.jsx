import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FaArrowLeft,
  FaArrowRight,
  FaBriefcase,
  FaCheck,
  FaCheckCircle,
  FaExclamationTriangle,
  FaPaperPlane,
  FaUser
} from 'react-icons/fa';
import { submitInquiry } from '../services/inquiriesService';
import { refreshScrollMotion } from '../lib/scrollMotion';
import { MagneticWrapper } from './MotionPrimitives';

const STEP_VARIANTS = {
  enter: (direction) => ({
    opacity: 0,
    x: direction >= 0 ? 28 : -28
  }),
  center: {
    opacity: 1,
    x: 0
  },
  exit: (direction) => ({
    opacity: 0,
    x: direction >= 0 ? -28 : 28
  })
};

const STEPS = [
  { id: 1, title: 'Your Details', short: 'Details', icon: FaUser },
  { id: 2, title: 'The Opportunity', short: 'Opportunity', icon: FaBriefcase },
  { id: 3, title: 'Message & Review', short: 'Review', icon: FaPaperPlane }
];

const OPPORTUNITY_TYPES = ['Internship', 'Collaboration', 'Project', 'Question'];
const FOCUS_AREAS = ['Software Engineering', 'Data/AI', 'QA', 'Other'];
const WORK_MODES = ['On-site', 'Hybrid', 'Remote'];
const TIMELINES = ['Q1 - Q2 2027', 'Q3 - Q4 2027', 'Flexible in 2027', 'Immediate / Short-term'];

const PROOF_CHIPS = [
  'Software Engineering, Data/AI, QA',
  'Ready for Jakarta',
  'Final-year Informatics, ITPLN'
];

const INITIAL_FORM = {
  name: '',
  email: '',
  organization: '',
  role: '',
  opportunityType: '',
  focusArea: '',
  workMode: '',
  timeline: '',
  subject: '',
  message: '',
  honeypot: ''
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const AdvancedContactForm = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [stepDirection, setStepDirection] = useState(1);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [touched, setTouched] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitState, setSubmitState] = useState({ status: 'idle', message: '' });

  useEffect(() => {
    refreshScrollMotion();
  }, [currentStep, submitState.status]);

  const updateField = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setTouched((prev) => ({ ...prev, [key]: true }));
    if (submitState.status === 'error') {
      setSubmitState({ status: 'idle', message: '' });
    }
  };

  const getStep1Errors = () => {
    const errors = {};
    if (formData.name.trim().length < 2) errors.name = 'Enter at least 2 characters.';
    if (!EMAIL_RE.test(formData.email.trim())) errors.email = 'Enter a valid email address.';
    if (formData.organization.trim().length < 2) {
      errors.organization = 'Enter your company, team, or campus organization.';
    }
    return errors;
  };

  const getStep2Errors = () => {
    const errors = {};
    if (!formData.opportunityType) errors.opportunityType = 'Select an opportunity type.';
    if (!formData.focusArea) errors.focusArea = 'Select a primary focus area.';
    if (!formData.workMode) errors.workMode = 'Select a work mode.';
    if (!formData.timeline) errors.timeline = 'Select a target timeline.';
    return errors;
  };

  const getStep3Errors = () => {
    const errors = {};
    if (formData.subject.trim().length < 3) errors.subject = 'Add a short subject (min 3 characters).';
    if (formData.message.trim().length < 20) {
      errors.message = 'Share at least 20 characters about the role, team, or scope.';
    }
    return errors;
  };

  const step1Errors = getStep1Errors();
  const step2Errors = getStep2Errors();
  const step3Errors = getStep3Errors();

  const canProceed = () => {
    if (currentStep === 1) return Object.keys(step1Errors).length === 0;
    if (currentStep === 2) return Object.keys(step2Errors).length === 0;
    if (currentStep === 3) return Object.keys(step3Errors).length === 0;
    return false;
  };

  const handleNext = () => {
    if (currentStep === 1) {
      setTouched((prev) => ({ ...prev, name: true, email: true, organization: true }));
    } else if (currentStep === 2) {
      setTouched((prev) => ({
        ...prev,
        opportunityType: true,
        focusArea: true,
        workMode: true,
        timeline: true
      }));
    }
    if (canProceed() && currentStep < 3) {
      setStepDirection(1);
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setStepDirection(-1);
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched((prev) => ({ ...prev, subject: true, message: true }));
    if (Object.keys(step1Errors).length > 0) {
      setCurrentStep(1);
      return;
    }
    if (Object.keys(step2Errors).length > 0) {
      setCurrentStep(2);
      return;
    }
    if (Object.keys(step3Errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmitState({ status: 'sending', message: '' });

    try {
      await submitInquiry({
        ...formData,
        source: 'lets-build'
      });
      setSubmitState({
        status: 'success',
        message: 'Your message has been logged in my inbox. I will follow up via email.'
      });
      setFormData(INITIAL_FORM);
      setTouched({});
    } catch (err) {
      setSubmitState({
        status: 'error',
        message: err?.message || 'Unable to send your message right now. Please email nadhilarsy@gmail.com directly.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const progressPercent = ((currentStep - 1) / (STEPS.length - 1)) * 100;

  return (
    <div id="lets-build" data-scroll-reveal="section" className="w-full max-w-5xl mx-auto">
      {/* Header */}
      <div className="text-center mb-10 space-y-4">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/35 text-xs font-cascadia font-semibold text-emerald-300">
          <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>Available from January 2027</span>
        </div>

        <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold font-moderniz text-white tracking-tight">
          <span className="text-[#00ffdc]">Let&apos;s Build</span> Something Useful
        </h2>

        <p className="text-sm sm:text-base text-slate-200 max-w-2xl mx-auto leading-relaxed">
          I build and test web platforms for real operational work. Tell me about your team, the role, and what needs to be built or improved.
        </p>

        {/* Non-clickable verified proof chips */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {PROOF_CHIPS.map((chip) => (
            <span
              key={chip}
              className="px-3.5 py-1.5 rounded-lg bg-[#0b1124] border border-white/15 font-cascadia text-xs text-cyan-100 select-text"
            >
              {chip}
            </span>
          ))}
        </div>

        <p className="text-xs font-cascadia text-slate-300 pt-1">
          Prefer direct email, links, or public comments?{' '}
          <a href="#get-in-touch" className="text-[#00ffdc] hover:underline font-semibold">
            Jump to Get in Touch
          </a>
        </p>
      </div>

      {/* Main Stepper Panel */}
      <div className="rounded-3xl bg-[#0b1124]/95 border border-cyan-400/25 shadow-[0_24px_60px_rgba(0,0,0,0.55)] overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#00ffdc] to-transparent opacity-80" />

        {/* Stepper Header */}
        <div className="px-5 sm:px-8 lg:px-10 pt-7 pb-6 border-b border-white/10 bg-[#080d1e]/90">
          <div className="relative flex items-center justify-between max-w-2xl mx-auto">
            {/* Base track */}
            <div
              aria-hidden="true"
              className="absolute top-5 left-6 right-6 h-0.5 bg-slate-800 overflow-hidden"
            >
              {/* UX #5: GPU-accelerated spring scaleX cyan progress track */}
              <motion.div
                className="h-full w-full bg-[#00ffdc] origin-left shadow-[0_0_10px_rgba(0,255,220,0.7)]"
                initial={false}
                animate={{ scaleX: progressPercent / 100 }}
                transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              />
            </div>

            {STEPS.map((step) => {
              const Icon = step.icon;
              const isCompleted = currentStep > step.id;
              const isActive = currentStep === step.id;
              return (
                <div
                  key={step.id}
                  className="relative z-10 flex flex-col items-center gap-2 text-center"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all duration-300 ${
                      isCompleted
                        ? 'bg-emerald-400/20 border-emerald-400 text-emerald-300'
                        : isActive
                          ? 'bg-[#00ffdc] border-[#00ffdc] text-[#060010] shadow-[0_0_18px_rgba(0,255,220,0.4)]'
                          : 'bg-[#0e1733] border-white/15 text-slate-400'
                    }`}
                  >
                    {isCompleted ? <FaCheck className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <div className="space-y-0.5">
                    <span className="block font-cascadia text-[10px] uppercase tracking-wider text-slate-400">
                      Step {step.id}
                    </span>
                    <span
                      className={`block text-xs sm:text-sm font-semibold ${
                        isActive ? 'text-[#00ffdc]' : isCompleted ? 'text-white' : 'text-slate-300'
                      }`}
                    >
                      <span className="hidden sm:inline">{step.title}</span>
                      <span className="sm:hidden">{step.short}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Form Content */}
        <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-8 lg:p-10">
          {/* Honeypot field (hidden from real users, catches basic bots) */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="lb-company-website">Leave this blank</label>
            <input
              id="lb-company-website"
              name="company_website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={formData.honeypot}
              onChange={(e) => updateField('honeypot', e.target.value)}
            />
          </div>

          {submitState.status === 'success' ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="py-8 text-center max-w-xl mx-auto space-y-4"
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
                <FaCheckCircle className="w-7 h-7 text-emerald-300" aria-hidden="true" />
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-white" data-no-reveal="true">
                Message Sent Successfully
              </h3>
              <p className="text-sm text-slate-200 leading-relaxed">{submitState.message}</p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitState({ status: 'idle', message: '' });
                    setCurrentStep(1);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#141f3d] border border-cyan-400/35 text-sm font-semibold text-white hover:border-[#00ffdc] hover:text-[#00ffdc] transition-colors"
                >
                  Send Another Inquiry
                </button>
              </div>
            </motion.div>
          ) : (
            <>
              <AnimatePresence mode="wait" custom={stepDirection}>
                {currentStep === 1 && (
                  <motion.div
                    key="step-1"
                    custom={stepDirection}
                    variants={STEP_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-5"
                  >
                    <div>
                      <h3 className="text-lg sm:text-xl font-bold text-white" data-no-reveal="true">
                        Your Details
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-300 mt-1">
                        Who should I reply to and which team or organization are you with?
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div>
                        <label
                          htmlFor="lb-name"
                          className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
                        >
                          Full Name <span className="text-[#00ffdc]">*</span>
                        </label>
                        <input
                          id="lb-name"
                          name="name"
                          type="text"
                          autoComplete="name"
                          placeholder="e.g. Budi Santoso"
                          value={formData.name}
                          onChange={(e) => updateField('name', e.target.value)}
                          className="w-full px-4 py-3 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25"
                          required
                        />
                        {touched.name && step1Errors.name && (
                          <p className="text-xs text-red-300 mt-1.5">{step1Errors.name}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="lb-email"
                          className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
                        >
                          Email Address <span className="text-[#00ffdc]">*</span>
                        </label>
                        <input
                          id="lb-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          placeholder="name@company.com"
                          value={formData.email}
                          onChange={(e) => updateField('email', e.target.value)}
                          className="w-full px-4 py-3 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25"
                          required
                        />
                        {touched.email && step1Errors.email && (
                          <p className="text-xs text-red-300 mt-1.5">{step1Errors.email}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="lb-org"
                          className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
                        >
                          Organization / Company <span className="text-[#00ffdc]">*</span>
                        </label>
                        <input
                          id="lb-org"
                          name="organization"
                          type="text"
                          autoComplete="organization"
                          placeholder="e.g. Engineering Team, PT Example"
                          value={formData.organization}
                          onChange={(e) => updateField('organization', e.target.value)}
                          className="w-full px-4 py-3 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25"
                          required
                        />
                        {touched.organization && step1Errors.organization && (
                          <p className="text-xs text-red-300 mt-1.5">{step1Errors.organization}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="lb-role"
                          className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
                        >
                          Your Role / Title <span className="text-slate-400">(Optional)</span>
                        </label>
                        <input
                          id="lb-role"
                          name="role"
                          type="text"
                          autoComplete="organization-title"
                          placeholder="e.g. Engineering Manager, Technical Recruiter"
                          value={formData.role}
                          onChange={(e) => updateField('role', e.target.value)}
                          className="w-full px-4 py-3 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25"
                        />
                      </div>
                    </div>
                  </motion.div>
                )}

                {currentStep === 2 && (
                  <motion.div
                    key="step-2"
                    custom={stepDirection}
                    variants={STEP_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-6"
                  >
                    <div>
                      <h3 className="text-lg sm:text-xl font-bold text-white" data-no-reveal="true">
                        The Opportunity
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-300 mt-1">
                        Select the type of role or collaboration, primary track, work arrangement, and target timeline.
                      </p>
                    </div>

                    <fieldset className="space-y-2.5">
                      <legend className="font-cascadia text-xs font-semibold text-slate-200">
                        Opportunity Type <span className="text-[#00ffdc]">*</span>
                      </legend>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {OPPORTUNITY_TYPES.map((opt) => {
                          const selected = formData.opportunityType === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => updateField('opportunityType', opt)}
                              aria-pressed={selected}
                              className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00ffdc] ${
                                selected
                                  ? 'bg-[#00ffdc] text-[#060010] border-[#00ffdc]'
                                  : 'bg-[#070d1f] text-slate-200 border-white/15 hover:border-cyan-400/50'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <fieldset className="space-y-2.5">
                      <legend className="font-cascadia text-xs font-semibold text-slate-200">
                        Focus Track <span className="text-[#00ffdc]">*</span>
                      </legend>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {FOCUS_AREAS.map((opt) => {
                          const selected = formData.focusArea === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => updateField('focusArea', opt)}
                              aria-pressed={selected}
                              className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00ffdc] ${
                                selected
                                  ? 'bg-[#00ffdc] text-[#060010] border-[#00ffdc]'
                                  : 'bg-[#070d1f] text-slate-200 border-white/15 hover:border-cyan-400/50'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <fieldset className="space-y-2.5">
                        <legend className="font-cascadia text-xs font-semibold text-slate-200">
                          Work Mode <span className="text-[#00ffdc]">*</span>
                        </legend>
                        <div className="grid grid-cols-3 gap-2.5">
                          {WORK_MODES.map((opt) => {
                            const selected = formData.workMode === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => updateField('workMode', opt)}
                                aria-pressed={selected}
                                className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00ffdc] ${
                                  selected
                                    ? 'bg-[#00ffdc] text-[#060010] border-[#00ffdc]'
                                    : 'bg-[#070d1f] text-slate-200 border-white/15 hover:border-cyan-400/50'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      <fieldset className="space-y-2.5">
                        <legend className="font-cascadia text-xs font-semibold text-slate-200">
                          Target Timeline <span className="text-[#00ffdc]">*</span>
                        </legend>
                        <div className="grid grid-cols-2 gap-2.5">
                          {TIMELINES.map((opt) => {
                            const selected = formData.timeline === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => updateField('timeline', opt)}
                                aria-pressed={selected}
                                className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00ffdc] ${
                                  selected
                                    ? 'bg-[#00ffdc] text-[#060010] border-[#00ffdc]'
                                    : 'bg-[#070d1f] text-slate-200 border-white/15 hover:border-cyan-400/50'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>
                    </div>
                  </motion.div>
                )}

                {currentStep === 3 && (
                  <motion.div
                    key="step-3"
                    custom={stepDirection}
                    variants={STEP_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-6"
                  >
                    <div>
                      <h3 className="text-lg sm:text-xl font-bold text-white" data-no-reveal="true">
                        Message &amp; Review
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-300 mt-1">
                        Write a clear summary of the role or work, review your details, then send.
                      </p>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label
                          htmlFor="lb-subject"
                          className="block font-cascadia text-xs font-semibold text-slate-200 mb-1.5"
                        >
                          Subject <span className="text-[#00ffdc]">*</span>
                        </label>
                        <input
                          id="lb-subject"
                          name="subject"
                          type="text"
                          placeholder="e.g. 2027 Software Engineering Intern - Web Platform Team"
                          value={formData.subject}
                          onChange={(e) => updateField('subject', e.target.value)}
                          className="w-full px-4 py-3 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25"
                          required
                        />
                        {touched.subject && step3Errors.subject && (
                          <p className="text-xs text-red-300 mt-1.5">{step3Errors.subject}</p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="lb-message"
                            className="block font-cascadia text-xs font-semibold text-slate-200"
                          >
                            Message <span className="text-[#00ffdc]">*</span>
                          </label>
                          <span className="font-cascadia text-[11px] text-slate-300">
                            {formData.message.trim().length} / 20 min chars
                          </span>
                        </div>
                        <textarea
                          id="lb-message"
                          name="message"
                          rows={4}
                          maxLength={1500}
                          placeholder="Outline the team context, stack, responsibilities, or questions you would like to discuss..."
                          value={formData.message}
                          onChange={(e) => updateField('message', e.target.value)}
                          className="w-full px-4 py-3 rounded-xl bg-[#070d1f] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#00ffdc] focus:ring-2 focus:ring-[#00ffdc]/25 resize-y"
                          required
                        />
                        {touched.message && step3Errors.message && (
                          <p className="text-xs text-red-300 mt-1.5">{step3Errors.message}</p>
                        )}
                      </div>
                    </div>

                    {/* Review Summary Card */}
                    <div className="rounded-2xl bg-[#070d1f] border border-cyan-400/25 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <span className="font-cascadia text-xs font-bold uppercase tracking-wider text-[#00ffdc]">
                          Submission Summary
                        </span>
                        <span className="font-cascadia text-[11px] text-slate-300">
                          Ready to review
                        </span>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                        <div>
                          <dt className="text-slate-400">From</dt>
                          <dd className="text-white font-medium break-words">
                            {formData.name} ({formData.email})
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Organization &amp; Role</dt>
                          <dd className="text-white font-medium break-words">
                            {formData.organization}
                            {formData.role ? ` · ${formData.role}` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Opportunity &amp; Track</dt>
                          <dd className="text-cyan-200 font-cascadia">
                            {formData.opportunityType} · {formData.focusArea}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Work Mode &amp; Timeline</dt>
                          <dd className="text-cyan-200 font-cascadia">
                            {formData.workMode} · {formData.timeline}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {submitState.status === 'error' && (
                <div
                  role="alert"
                  className="mt-5 p-3.5 rounded-xl bg-red-500/15 border border-red-400/40 flex items-start gap-2.5 text-xs text-red-200"
                >
                  <FaExclamationTriangle className="flex-shrink-0 mt-0.5 text-red-300" aria-hidden="true" />
                  <span>{submitState.message}</span>
                </div>
              )}

              {/* Navigation Bar */}
              <div className="mt-8 pt-5 border-t border-white/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={currentStep === 1 || isSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#070d1f] border border-white/15 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-400/50 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <FaArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>

                {currentStep < 3 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={!canProceed()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs sm:text-sm hover:bg-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <span>Next Step</span>
                    <FaArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <MagneticWrapper maxOffset={4}>
                    <button
                      type="submit"
                      disabled={!canProceed() || isSubmitting}
                      className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[44px] rounded-xl bg-[#00ffdc] text-[#060010] font-bold text-xs sm:text-sm hover:bg-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <FaPaperPlane className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isSubmitting ? 'Sending...' : 'Send Message'}</span>
                    </button>
                  </MagneticWrapper>
                )}
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};

export default AdvancedContactForm;
