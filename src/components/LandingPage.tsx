import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  FileText,
  Quote,
  GitBranch,
  ListChecks,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface LandingPageProps {
  onEnterWorkspace: (startFresh?: boolean) => void;
}

const PREVIEW_TABS = ['confirmed', 'unclear', 'missing'] as const;
type PreviewTab = (typeof PREVIEW_TABS)[number];

const AI_ANALYSIS_IMG = '/src/assets/images/ai_analysis_editorial_1796616917263.jpg';
const CLARIFICATION_IMG =
  '/src/assets/images/clarification_alignment_editorial_1796616918408.jpg';
const STUDIO_IMG = '/src/assets/images/studio_workspace_editorial_1796616918749.jpg';

export function LandingPage({ onEnterWorkspace }: LandingPageProps) {
  const { user, signInWithGoogle, signingIn } = useAuth();
  const [previewTab, setPreviewTab] = useState<PreviewTab>('confirmed');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const handleLoginClick = async () => {
    if (user) {
      onEnterWorkspace(false);
      return;
    }
    const signedIn = await signInWithGoogle();
    if (signedIn) {
      onEnterWorkspace(false);
    }
  };

  const handleStartClick = () => {
    onEnterWorkspace(true);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div id="home" className="min-h-screen bg-[#FAF9FC] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAF9FC]/90 backdrop-blur-md border-b border-[#E6E2EE]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#home"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-[#4C1D95] text-white flex items-center justify-center text-xs font-bold">
              B
            </span>
            BriefReady
          </a>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <a
              href="#home"
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </a>
            <a
              href="#features"
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <button
              type="button"
              onClick={handleLoginClick}
              disabled={signingIn}
              className="hover:text-[#0F172A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Workspace' : signingIn ? 'Signing in...' : 'Login'}
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleStartClick}
              className="px-4 py-2 text-sm font-medium text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="max-w-[1200px] mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 space-y-6"
            >
              <p className="text-sm font-medium text-[#4C1D95]">
                Turn Unclear Client Requests into Clear Project Briefs
              </p>

              <h1
                className="font-bold tracking-tight text-[#0F172A] leading-[1.08]"
                style={{
                  fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)',
                  textWrap: 'balance',
                }}
              >
                Turn Client Ideas into Clear, Build-Ready Project Briefs.
              </h1>

              <p className="text-base lg:text-lg text-[#475569] leading-relaxed max-w-xl">
                Analyze requirements, identify missing information, clarify
                ambiguities, and generate structured project briefs using AI.
                Every extracted scope item stays tied to exact client wording—never
                hidden assumptions.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleStartClick}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create New Brief
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('how-it-works')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  See How It Works
                </button>
              </div>

              <div className="pt-4 border-t border-[#E6E2EE] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#64748B]">
                <span>Evidence-backed quotes</span>
                <span aria-hidden="true">·</span>
                <span>Dependency detection</span>
                <span aria-hidden="true">·</span>
                <span>Editable PDF briefs</span>
              </div>
            </motion.div>

            {/* Interactive Professional Dashboard Preview */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden shadow-sm">
                {/* Preview Top Bar */}
                <div className="px-5 py-3.5 border-b border-[#E6E2EE] bg-[#F7F5FA] flex items-center justify-between gap-4">
                  <div className="text-xs font-medium text-[#475569] truncate">
                    Analysis Preview · Client Web Portal Request
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] whitespace-nowrap shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Critical decisions pending</span>
                  </div>
                </div>

                {/* Original Client Message Box */}
                <div className="px-5 py-4 border-b border-[#E6E2EE] bg-[#FAF9FC]">
                  <div className="text-xs font-medium text-[#64748B] mb-1.5">
                    Original client message
                  </div>
                  <p className="text-sm text-[#0F172A] leading-relaxed font-mono">
                    &ldquo;Build a{' '}
                    <span className="bg-[#FEF3C7] text-[#92400E] px-1 rounded">
                      modern website quickly
                    </span>{' '}
                    with{' '}
                    <span className="bg-[#DCFCE7] text-[#166534] px-1 rounded">
                      login
                    </span>{' '}
                    and{' '}
                    <span className="bg-[#DCFCE7] text-[#166534] px-1 rounded">
                      payment functionality
                    </span>
                    .&rdquo;
                  </p>
                </div>

                {/* Interactive Segmented Control */}
                <div className="px-5 pt-4">
                  <div className="inline-flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setPreviewTab('confirmed')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        previewTab === 'confirmed'
                          ? 'bg-white text-[#15803D] shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      Confirmed (2)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab('unclear')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        previewTab === 'unclear'
                          ? 'bg-white text-[#B45309] shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      Unclear (2)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab('missing')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        previewTab === 'missing'
                          ? 'bg-white text-[#B91C1C] shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      Missing (5)
                    </button>
                  </div>
                </div>

                {/* Tab Content */}
                <div className="p-5 divide-y divide-[#E6E2EE]">
                  {previewTab === 'confirmed' && (
                    <>
                      <div className="pb-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            User Authentication
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] whitespace-nowrap shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirmed
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          The website must include user login capability.
                        </p>
                        <div className="text-xs text-[#64748B] font-mono pt-1">
                          Evidence: &ldquo;login&rdquo; · Authentication
                        </div>
                      </div>
                      <div className="pt-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            Online Payment Support
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] whitespace-nowrap shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirmed
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          Users must be able to complete payments on the website.
                        </p>
                        <div className="text-xs text-[#64748B] font-mono pt-1">
                          Evidence: &ldquo;payment functionality&rdquo; · Payments
                        </div>
                      </div>
                    </>
                  )}

                  {previewTab === 'unclear' && (
                    <>
                      <div className="pb-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            Visual Style &ldquo;Modern Website&rdquo;
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] whitespace-nowrap shrink-0">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Unclear
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          &ldquo;Modern&rdquo; is subjective and does not specify brand
                          guidelines, page count, or visual references.
                        </p>
                        <div className="text-xs text-[#64748B] font-mono pt-1">
                          Evidence: &ldquo;modern website&rdquo; · Suggested: Do you have
                          existing branding or reference sites?
                        </div>
                      </div>
                      <div className="pt-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            Delivery Timeline &ldquo;Quickly&rdquo;
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] whitespace-nowrap shrink-0">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Unclear
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          No concrete target launch date or milestone window is defined.
                        </p>
                        <div className="text-xs text-[#64748B] font-mono pt-1">
                          Evidence: &ldquo;quickly&rdquo; · Suggested: What exact launch
                          date are you targeting?
                        </div>
                      </div>
                    </>
                  )}

                  {previewTab === 'missing' && (
                    <>
                      <div className="pb-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            Payment Gateway &amp; Billing Model
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] whitespace-nowrap shrink-0">
                            <HelpCircle className="w-3.5 h-3.5" />
                            Missing
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          Not mentioned in original request. Required to choose between
                          one-time checkout, subscriptions, and provider APIs.
                        </p>
                      </div>
                      <div className="pt-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            User Roles, Page Count &amp; Content Ownership
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] whitespace-nowrap shrink-0">
                            <HelpCircle className="w-3.5 h-3.5" />
                            Missing
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          Not mentioned in original request. Clarify who writes copy, how
                          many pages are needed, and whether admins need a separate view.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Core Features Section with Editorial Illustrations */}
        <section
          id="features"
          className="border-t border-[#E6E2EE] bg-white py-20 lg:py-24"
        >
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="max-w-2xl mb-14 space-y-3">
              <p className="text-sm font-medium text-[#4C1D95]">
                Core Capabilities
              </p>
              <h2
                className="text-3xl lg:text-4xl font-bold tracking-tight text-[#0F172A]"
                style={{ textWrap: 'balance' }}
              >
                Built to eliminate guesswork before a single line of code is written.
              </h2>
              <p className="text-base text-[#475569] leading-relaxed">
                BriefReady separates verified client statements from ambiguities and
                omissions so freelancers and engineering teams quote accurately.
              </p>
            </div>

            {/* Asymmetric Visual + Feature Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch mb-12">
              {/* Illustration 1: AI Requirement Analysis */}
              <div className="lg:col-span-6 rounded-2xl border border-[#E6E2EE] bg-[#FAF9FC] overflow-hidden flex flex-col">
                <div className="aspect-[4/3] w-full bg-[#F3F1F7] overflow-hidden">
                  {!imgErrors.analysis ? (
                    <img
                      src={AI_ANALYSIS_IMG}
                      alt="Prism separating a raw client request into confirmed, unclear, and missing requirements"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgErrors((prev) => ({ ...prev, analysis: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-[#4C1D95]">
                      <Quote className="w-10 h-10 mb-3 opacity-70" />
                      <span className="text-sm font-medium">
                        Evidence-Based Requirement Analysis
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-6 space-y-2">
                  <h3 className="text-lg font-semibold text-[#0F172A]">
                    01. AI Requirement Analysis &amp; Evidence Extraction
                  </h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Every confirmed and unclear item links directly to its exact
                    source phrase in the client&apos;s original message. If a phrase
                    was not stated, BriefReady refuses to fabricate a quotation.
                  </p>
                </div>
              </div>

              {/* Illustration 2: Requirement Clarification */}
              <div className="lg:col-span-6 rounded-2xl border border-[#E6E2EE] bg-[#FAF9FC] overflow-hidden flex flex-col">
                <div className="aspect-[4/3] w-full bg-[#F3F1F7] overflow-hidden">
                  {!imgErrors.clarification ? (
                    <img
                      src={CLARIFICATION_IMG}
                      alt="Structured architectural brief cards aligned for client review and clarification"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgErrors((prev) => ({ ...prev, clarification: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-[#4C1D95]">
                      <ListChecks className="w-10 h-10 mb-3 opacity-70" />
                      <span className="text-sm font-medium">
                        Smart Clarification &amp; Brief Alignment
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-6 space-y-2">
                  <h3 className="text-lg font-semibold text-[#0F172A]">
                    02. Smart Clarification &amp; Project Brief Generation
                  </h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Turn gaps and dependent decisions into prioritized client
                    questions—Critical, Important, or Optional—while maintaining an
                    editable brief that marks open fields as To Be Confirmed.
                  </p>
                </div>
              </div>
            </div>

            {/* Four Structured Feature Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="p-6 rounded-xl border border-[#E6E2EE] bg-white space-y-3">
                <FileText className="w-5 h-5 text-[#4C1D95]" />
                <h3 className="text-base font-semibold text-[#0F172A]">
                  AI Requirement Analysis
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Dissects messy emails and chat transcripts into Confirmed,
                  Unclear, and Missing lists powered by Groq structured JSON output.
                </p>
              </div>

              <div className="p-6 rounded-xl border border-[#E6E2EE] bg-white space-y-3">
                <Quote className="w-5 h-5 text-[#4C1D95]" />
                <h3 className="text-base font-semibold text-[#0F172A]">
                  Evidence-Based Extraction
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Verifies every quotation verbatim against the original client
                  message so teams can audit scope decisions in seconds.
                </p>
              </div>

              <div className="p-6 rounded-xl border border-[#E6E2EE] bg-white space-y-3">
                <GitBranch className="w-5 h-5 text-[#4C1D95]" />
                <h3 className="text-base font-semibold text-[#0F172A]">
                  Smart Clarification
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Detects hidden feature dependencies and ranks client questions by
                  delivery impact, paired with a clear development readiness check.
                </p>
              </div>

              <div className="p-6 rounded-xl border border-[#E6E2EE] bg-white space-y-3">
                <ListChecks className="w-5 h-5 text-[#4C1D95]" />
                <h3 className="text-base font-semibold text-[#0F172A]">
                  Project Brief Generation
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Produces a nine-section editable brief saved to PostgreSQL—ready
                  to refine, copy, or download as a clean client-ready PDF.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="py-20 lg:py-24 bg-[#FAF9FC]">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-between space-y-8">
                <div className="space-y-3">
                  <p className="text-sm font-medium text-[#4C1D95]">
                    How It Works
                  </p>
                  <h2
                    className="text-3xl font-bold tracking-tight text-[#0F172A]"
                    style={{ textWrap: 'balance' }}
                  >
                    From raw inbox message to signed-off specification.
                  </h2>
                </div>

                <div className="space-y-6 divide-y divide-[#E6E2EE]">
                  <div className="pt-2 space-y-1.5">
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      01. Paste the original client message
                    </h3>
                    <p className="text-sm text-[#475569] leading-relaxed">
                      Drop in an email, call summary, or chat request. BriefReady
                      preserves the verbatim source text permanently alongside your
                      project.
                    </p>
                  </div>
                  <div className="pt-5 space-y-1.5">
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      02. Inspect evidence, gaps, and dependencies
                    </h3>
                    <p className="text-sm text-[#475569] leading-relaxed">
                      Review Confirmed, Unclear, and Missing requirements separately,
                      check related decisions to clarify, and see exact blockers
                      preventing planning readiness.
                    </p>
                  </div>
                  <div className="pt-5 space-y-1.5">
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      03. Clarify with the client and export the brief
                    </h3>
                    <p className="text-sm text-[#475569] leading-relaxed">
                      Copy prioritized questions to send to your client, mark answers
                      resolved as they arrive, edit the structured brief, and download
                      as PDF.
                    </p>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleStartClick}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Create New Brief
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="h-full min-h-[340px] rounded-2xl overflow-hidden border border-[#E6E2EE] bg-[#F3F1F7]">
                  {!imgErrors.studio ? (
                    <img
                      src={STUDIO_IMG}
                      alt="Product engineering team reviewing structured specifications in a daylight studio"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgErrors((prev) => ({ ...prev, studio: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-10 text-[#475569] text-sm">
                      Structured Specification Workflow
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E6E2EE] bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#64748B]">
          <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
            <span className="w-5 h-5 rounded bg-[#4C1D95] text-white flex items-center justify-center text-[11px] font-bold">
              B
            </span>
            BriefReady
          </div>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-[#0F172A] transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#0F172A] transition-colors">
              How It Works
            </a>
            <button
              type="button"
              onClick={handleStartClick}
              className="hover:text-[#0F172A] transition-colors cursor-pointer"
            >
              Open Workspace
            </button>
          </div>
          <div className="text-xs text-[#94A3B8]">
            Evidence-based project scoping for software teams.
          </div>
        </div>
      </footer>
    </div>
  );
}
