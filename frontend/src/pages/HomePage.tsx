import {
  Accordion,
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Container,
  Divider,
  Group,
  List,
  Paper,
  rem,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
  Tabs,
} from "@mantine/core";
import { useAuth } from "../auth/AuthContext";
import { ApplicationQuestionsChat } from "../components/ApplicationQuestionsChat";
import { highlightTermsInText } from "../highlightTerms";
import { useDisclosure, useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { Dropzone } from "@mantine/dropzone";
import {
  IconAlertCircle,
  IconBriefcase,
  IconCheck,
  IconCopy,
  IconDownload,
  IconFileCv,
  IconMail,
  IconMessageQuestion,
  IconPlayerStop,
  IconSparkles,
  IconUpload,
  IconUser,
  IconWriting,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  tailorApi,
  coverLetterApi,
  resumeApi,
  jobFilterBlockFrom,
  type JobFilterBlock,
  type ResumeAccess,
  type TailorResponse,
  type CoverLetterResponse,
} from "../auth/api";

import {
  parseExperienceCardMeta,
  segmentLabeledSkills,
  splitExperienceBlocks,
  splitSkillsParts,
} from "../formatResumeSections";

const ACCEPT = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/pdf",
  ".docx",
  ".doc",
  ".pdf",
];

const REMOTE_FILTER_KEY = "jobbot.remoteNonFederalOnly";

/** "Insufficient Balance" (DeepSeek 402) / "insufficient_quota" (OpenAI 429) → the account needs a top-up. */
function isOutOfCredit(error: string | null | undefined): boolean {
  return /insufficient[_ ](balance|quota)|credit_balance_exhausted|no credits remaining/i.test(error || "");
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<string | null>("resume");
  // The owner decides per member whether the "Application questions" tab is available.
  const { user } = useAuth();
  const canUseQuestions = Boolean(user?.can_use_application_questions);
  useEffect(() => {
    if (!canUseQuestions && activeTab === "questions") setActiveTab("resume");
  }, [canUseQuestions, activeTab]);
  const [file, setFile] = useState<File | null>(null);
  // Which resume names this member may generate for (profile-name lock).
  const [resumeAccess, setResumeAccess] = useState<ResumeAccess | null>(null);
  useEffect(() => {
    resumeApi.access().then(setResumeAccess).catch(() => setResumeAccess(null));
  }, []);
  // Bidders always generate from their assigned team member's base resume.
  const usesTeamResume = Boolean(resumeAccess?.uses_team_member_resume);
  // A dropped file, or the base resume (own, or a bidder's team member's).
  const hasResumeSource = Boolean(file || resumeAccess?.has_base_resume);
  const [jobDescription, setJobDescription] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [enableBold, setEnableBold] = useState(true);
  const [remoteNonFederalOnly, setRemoteNonFederalOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem(REMOTE_FILTER_KEY) === "true";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(REMOTE_FILTER_KEY, String(remoteNonFederalOnly));
    } catch {
      /* preference just won't persist */
    }
  }, [remoteNonFederalOnly]);
  const [jobFilterBlock, setJobFilterBlock] = useState<JobFilterBlock | null>(null);
  // Tailored-resume downloads for the job currently pasted. Keyed on the posting text
  // (whitespace-insensitive), so pasting a different job starts again from zero.
  const jobKey = useMemo(() => jobDescription.replace(/\s+/g, " ").trim(), [jobDescription]);
  const [downloads, setDownloads] = useState<{ job: string; count: number }>({ job: "", count: 0 });
  const downloadCount = jobKey && downloads.job === jobKey ? downloads.count : 0;
  const countDownload = useCallback(() => {
    if (!jobKey) return;
    setDownloads((prev) => ({ job: jobKey, count: prev.job === jobKey ? prev.count + 1 : 1 }));
  }, [jobKey]);
  const [loading, setLoading] = useState(false);
  const tailorAbortRef = useRef<AbortController | null>(null);
  const [coverLetterLoading, setCoverLetterLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverLetterError, setCoverLetterError] = useState<string | null>(null);
  const [result, setResult] = useState<TailorResponse | null>(null);
  const [coverLetterResult, setCoverLetterResult] = useState<CoverLetterResponse | null>(null);
  const [resultPanelOpen, { open: openResultPanel, toggle: toggleResultPanel }] = useDisclosure(true);
  const [tailoredDocxUrl, setTailoredDocxUrl] = useState<string | null>(null);
  const [tailoredPdfUrl, setTailoredPdfUrl] = useState<string | null>(null);
  const [coverLetterPdfUrl, setCoverLetterPdfUrl] = useState<string | null>(null);
  const isNarrow = useMediaQuery("(max-width: 62em)");

  useEffect(() => {
    if (!result?.docx_base64) {
      setTailoredDocxUrl(null);
      return;
    }
    try {
      const binary = atob(result.docx_base64);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const url = URL.createObjectURL(blob);
      setTailoredDocxUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setTailoredDocxUrl(null);
    }
  }, [result?.docx_base64]);

  useEffect(() => {
    if (!result?.pdf_base64) {
      setTailoredPdfUrl(null);
      return;
    }
    try {
      const binary = atob(result.pdf_base64);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      setTailoredPdfUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setTailoredPdfUrl(null);
    }
  }, [result?.pdf_base64]);

  useEffect(() => {
    if (!coverLetterResult?.pdf_base64) {
      setCoverLetterPdfUrl(null);
      return;
    }
    try {
      const binary = atob(coverLetterResult.pdf_base64);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      setCoverLetterPdfUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setCoverLetterPdfUrl(null);
    }
  }, [coverLetterResult?.pdf_base64]);

  const canSubmit = useMemo(
    () => hasResumeSource && jobDescription.trim().length > 20,
    [hasResumeSource, jobDescription],
  );

  const resetQualificationReview = useCallback(() => {
    setResult(null);
  }, []);

  const onRejectFiles = useCallback(() => {
    notifications.show({
      title: "Unsupported file",
      message: "Use a Word (.docx) or PDF (.pdf) resume, max 15 MB.",
      color: "red",
      icon: <IconX size={18} />,
    });
  }, []);

  const onSubmit = useCallback(async () => {
    if (!hasResumeSource) return;
    const controller = new AbortController();
    tailorAbortRef.current = controller;
    setLoading(true);
    setError(null);
    setJobFilterBlock(null);
    setResult(null);
    try {
      const data = await tailorApi.tailor(
        file,
        jobDescription,
        enableBold,
        [],
        "",
        "",
        remoteNonFederalOnly,
        controller.signal,
      );
      setResult(data);
      if (isNarrow) openResultPanel();
    } catch (e) {
      if (controller.signal.aborted) {
        notifications.show({
          title: "Generation stopped",
          message: "No résumé was generated. Fix the inputs and generate again.",
          color: "gray",
        });
        return;
      }
      const block = jobFilterBlockFrom(e);
      if (block) setJobFilterBlock(block);
      else setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      if (tailorAbortRef.current === controller) tailorAbortRef.current = null;
      setLoading(false);
    }
  }, [
    file,
    hasResumeSource,
    jobDescription,
    enableBold,
    remoteNonFederalOnly,
    isNarrow,
    openResultPanel,
  ]);

  const stopTailoring = useCallback(() => tailorAbortRef.current?.abort(), []);
  // Leaving the page shouldn't keep paying for a résumé nobody will see.
  useEffect(() => () => tailorAbortRef.current?.abort(), []);

  const onCoverLetterSubmit = useCallback(async () => {
    if (!hasResumeSource) return;
    setCoverLetterLoading(true);
    setCoverLetterError(null);
    setCoverLetterResult(null);
    try {
      const data = await coverLetterApi.generate(file, jobDescription, companyName.trim());
      setCoverLetterResult(data);
      if (isNarrow) openResultPanel();
    } catch (e) {
      setCoverLetterError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setCoverLetterLoading(false);
    }
  }, [file, hasResumeSource, jobDescription, companyName, isNarrow, openResultPanel]);

  const copyResult = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.tailored_resume);
      notifications.show({
        title: "Copied",
        message: "Full resume text is on your clipboard.",
        color: "teal",
        icon: <IconCheck size={18} />,
      });
    } catch {
      notifications.show({
        title: "Copy failed",
        message: "Your browser blocked clipboard access.",
        color: "orange",
      });
    }
  };

  const copySection = async (text: string, sectionLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notifications.show({
        title: "Copied",
        message: `${sectionLabel} copied to clipboard.`,
        color: "teal",
        icon: <IconCheck size={18} />,
      });
    } catch {
      notifications.show({
        title: "Copy failed",
        message: "Your browser blocked clipboard access.",
        color: "orange",
      });
    }
  };

  const copyCoverLetter = async () => {
    if (!coverLetterResult) return;
    try {
      await navigator.clipboard.writeText(coverLetterResult.cover_letter);
      notifications.show({
        title: "Copied",
        message: "Cover letter copied to clipboard.",
        color: "teal",
        icon: <IconCheck size={18} />,
      });
    } catch {
      notifications.show({
        title: "Copy failed",
        message: "Your browser blocked clipboard access.",
        color: "orange",
      });
    }
  };

  const resultHeight = { base: "min(52dvh, 420px)", sm: "min(58dvh, 520px)", lg: "min(68dvh, 640px)" };

  const experienceBlocks = useMemo(
    () => splitExperienceBlocks(result?.tailored_experience ?? ""),
    [result?.tailored_experience],
  );
  const experienceBulletCount = useMemo(() => {
    const exp = result?.tailored_experience ?? "";
    return exp.split(/\r?\n/).filter((line) => /^\s*[-•*–—●]\s+\S/.test(line.trim())).length;
  }, [result?.tailored_experience]);

  const skillsDisplay = useMemo(() => {
    const raw = result?.tailored_skills ?? "";
    const parts = splitSkillsParts(raw);
    const segments = segmentLabeledSkills(parts.body);
    return { parts, segments };
  }, [result?.tailored_skills]);

  const downloadCountBadge = (
    <Tooltip label="Tailored resumes downloaded for the job pasted now. Resets when you paste another job." withArrow multiline w={240}>
      <Badge color={downloadCount ? "teal" : "gray"} variant="light" size="sm" leftSection={<IconDownload size={12} />}>
        {downloadCount} downloaded for this job
      </Badge>
    </Tooltip>
  );

  const docxExportPanel =
    result && result.export_mode === "fresh_pdf" && (tailoredPdfUrl || tailoredDocxUrl) ? (
      <Paper withBorder radius="md" p="md" bg="dark.7">
        <Stack gap="sm">
          <Stack gap={4}>
            <Group justify="space-between" gap="xs">
              <Text fw={600} size="sm">
                Your tailored resume
              </Text>
              {downloadCountBadge}
            </Group>
            <Text size="xs" c="dimmed" maw={520}>
              Built with your selected smart CV template
              {result.template_label ? `: ${result.template_label}` : ""}. Sections are mapped to the correct
              layout fields (contact, summary, skills, experience, education). Download it as PDF or an editable Word file.
            </Text>
          </Stack>
          <Group gap="sm">
            {tailoredPdfUrl ? (
              <Button
                component="a"
                href={tailoredPdfUrl}
                download={result.pdf_download_filename || "resume-tailored.pdf"}
                onClick={countDownload}
                leftSection={<IconDownload size={18} />}
                variant="filled"
                color="teal"
                size="sm"
              >
                Download PDF
              </Button>
            ) : null}
            {tailoredDocxUrl ? (
              <Button
                component="a"
                href={tailoredDocxUrl}
                download={result.download_filename || "resume-tailored.docx"}
                onClick={countDownload}
                leftSection={<IconDownload size={18} />}
                variant="light"
                color="teal"
                size="sm"
              >
                Download Word (.docx)
              </Button>
            ) : null}
          </Group>
        </Stack>
      </Paper>
    ) : result && tailoredDocxUrl ? (
      <Paper withBorder radius="md" p="md" bg="dark.7">
        <Stack gap="sm">
          <Stack gap={4}>
            <Group justify="space-between" gap="xs">
              <Text fw={600} size="sm">
                Your tailored resume
              </Text>
              {downloadCountBadge}
            </Group>
            <Text size="xs" c="dimmed" maw={520}>
              Built from your uploaded .docx template. Text is updated in place so fonts, spacing, and layout stay the same.
            </Text>
          </Stack>
          <Group gap="sm">
            <Button
              component="a"
              href={tailoredDocxUrl}
              download={result.download_filename || "resume-tailored.docx"}
              onClick={countDownload}
              leftSection={<IconDownload size={18} />}
              variant="filled"
              color="teal"
              size="sm"
            >
              Download Word (.docx)
            </Button>
            {tailoredPdfUrl ? (
              <Button
                component="a"
                href={tailoredPdfUrl}
                download={result.pdf_download_filename || "resume-tailored.pdf"}
                onClick={countDownload}
                leftSection={<IconDownload size={18} />}
                variant="light"
                color="teal"
                size="sm"
              >
                Download PDF
              </Button>
            ) : null}
          </Group>
          {!tailoredPdfUrl ? (
            <Text size="xs" c="dimmed">
              PDF conversion requires Microsoft Word or LibreOffice on the server. The Word file is always available.
            </Text>
          ) : null}
        </Stack>
      </Paper>
    ) : result && !tailoredDocxUrl && result.export_mode !== "fresh_pdf" ? (
      <Alert variant="light" color="orange" title="Word export unavailable" icon={<IconAlertCircle size={18} />}>
        Tailored text sections were generated, but the .docx could not be updated. Add clear section headers (Summary,
        Experience, Skills, Education) to your template and try again.
      </Alert>
    ) : null;

  const sharedInputsPaper = (
    <Paper
      component="section"
      aria-labelledby="inputs-heading"
      p={{ base: "md", sm: "lg" }}
      radius="lg"
      withBorder
      shadow="sm"
    >
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Title order={2} id="inputs-heading" size="h4">
            Inputs
          </Title>
          {isNarrow && activeTab === "resume" && result ? (
            <Button variant="light" size="xs" onClick={toggleResultPanel}>
              {resultPanelOpen ? "Hide result" : "Show result"}
            </Button>
          ) : null}
          {isNarrow && activeTab === "cover-letter" && coverLetterResult ? (
            <Button variant="light" size="xs" onClick={toggleResultPanel}>
              {resultPanelOpen ? "Hide result" : "Show result"}
            </Button>
          ) : null}
        </Group>

        {usesTeamResume ? (
          <Paper withBorder radius="md" p="md" bg="dark.7">
            <Group gap="sm" wrap="nowrap" align="flex-start">
              <ThemeIcon size={40} radius="xl" variant="light" color={resumeAccess?.has_base_resume ? "teal" : "yellow"}>
                <IconFileCv size={22} stroke={1.5} />
              </ThemeIcon>
              <Stack gap={2} miw={0}>
                {resumeAccess?.has_base_resume ? (
                  <>
                    <Text size="sm" fw={600}>
                      Using {resumeAccess.team_member_name}'s base resume
                    </Text>
                    <Text size="xs" c="dimmed">
                      {resumeAccess.base_resume_name || "Base resume"}
                      {resumeAccess.base_resume_updated_at
                        ? ` · updated ${new Date(resumeAccess.base_resume_updated_at).toLocaleDateString()}`
                        : ""}
                      {" "}— managed by your team member; bidders don't upload resumes.
                    </Text>
                  </>
                ) : (
                  <Text size="sm" c="yellow.4">
                    {resumeAccess?.reason ||
                      `${resumeAccess?.team_member_name || "Your team member"} hasn't saved a base resume yet — ask them to upload it on the Applications page.`}
                  </Text>
                )}
              </Stack>
            </Group>
          </Paper>
        ) : (
          <>
          {resumeAccess?.has_base_resume && !file ? (
            <Text size="xs" c="dimmed">
              No file? Your base resume{" "}
              <Text span fw={600} c="gray.3">
                {resumeAccess.base_resume_name || ""}
              </Text>{" "}
              (from your Profile page) is used.
            </Text>
          ) : null}

          <Dropzone
            onDrop={(files) => {
              setFile(files[0]);
              setError(null);
              setCoverLetterError(null);
              resetQualificationReview();
            }}
            onReject={onRejectFiles}
            maxSize={15 * 1024 ** 2}
            maxFiles={1}
            accept={ACCEPT}
            multiple={false}
            radius="md"
            styles={{
              root: {
                minHeight: isNarrow ? rem(140) : rem(160),
              },
            }}
          >
            <Group justify="center" gap="xl" mih={120} style={{ pointerEvents: "none" }}>
              <Dropzone.Accept>
                <ThemeIcon size={56} radius="xl" color="teal" variant="light">
                  <IconUpload size={28} stroke={1.5} />
                </ThemeIcon>
              </Dropzone.Accept>
              <Dropzone.Reject>
                <ThemeIcon size={56} radius="xl" color="red" variant="light">
                  <IconX size={28} stroke={1.5} />
                </ThemeIcon>
              </Dropzone.Reject>
              <Dropzone.Idle>
                <ThemeIcon size={56} radius="xl" color="gray" variant="light">
                  <IconFileCv size={28} stroke={1.5} />
                </ThemeIcon>
              </Dropzone.Idle>
              <Stack gap={4} miw={0} style={{ flex: 1 }}>
                <Text size="sm" fw={600} ta={{ base: "center", xs: "left" }}>
                  Drop your resume here
                </Text>
                <Text size="xs" c="dimmed" ta={{ base: "center", xs: "left" }} lineClamp={3}>
                  Word (.docx) or PDF (.pdf) resume — used for tailoring and cover letter context
                </Text>
              </Stack>
            </Group>
          </Dropzone>

          {file ? (
            <Group justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm" truncate title={file.name} style={{ flex: 1 }}>
                <Text span fw={500}>
                  Selected:
                </Text>{" "}
                {file.name}
              </Text>
              <Button
                variant="default"
                size="compact-sm"
                onClick={() => {
                  setFile(null);
                  resetQualificationReview();
                }}
              >
                Clear
              </Button>
            </Group>
          ) : null}
          </>
        )}

        <Textarea
          label={
            <Group gap="xs" component="span" style={{ display: "inline-flex" }}>
              Job description
              {jobKey ? downloadCountBadge : null}
            </Group>
          }
          description="Paste the full posting — richer text yields better results."
          placeholder="Responsibilities, requirements, tools, seniority…"
          value={jobDescription}
          onChange={(e) => {
            setJobDescription(e.target.value);
            setError(null);
            setJobFilterBlock(null);
            setCoverLetterError(null);
            resetQualificationReview();
          }}
          autosize
          minRows={isNarrow ? 8 : 10}
          maxRows={24}
          size="md"
        />
      </Stack>
    </Paper>
  );

  const resumeControls = (
    <Paper p={{ base: "md", sm: "lg" }} radius="lg" withBorder shadow="sm">
      <Stack gap="md">
        <Paper withBorder radius="md" p="md" bg="dark.7">
          <Stack gap={4}>
            <Text fw={700}>Generate an ideal sample résumé</Text>
            <Text size="sm" c="dimmed">
              The generator preserves the source name, contact details, employers, titles, dates, and education, then creates fictional perfect-match Summary, Skills, and Work Experience content for developer testing.
            </Text>
          </Stack>
        </Paper>
        <Checkbox
          label="Bold important job keywords in the Word download"
          checked={enableBold}
          onChange={(e) => setEnableBold(e.currentTarget.checked)}
        />
        <Checkbox
          label="Only fully remote, non-federal jobs"
          description="Block generation when the posting is hybrid, on-site, or a federal / security-clearance job."
          checked={remoteNonFederalOnly}
          onChange={(e) => {
            setRemoteNonFederalOnly(e.currentTarget.checked);
            setJobFilterBlock(null);
          }}
        />
        {/* Legacy qualification questionnaire intentionally removed from the visible sample-generation flow.
        {!qualificationAnalysis ? (
          <>
            <Stack gap={4}>
              <Text fw={700}>Check missing qualifications first</Text>
              <Text size="sm" c="dimmed">
                The app compares the job requirements with the uploaded resume and asks only about important evidence
                that is missing or too vague. It does not generate the resume during this step.
              </Text>
            </Stack>
            <Button
              fullWidth
              size="md"
              leftSection={<IconSparkles size={20} />}
              disabled={!canSubmit || analysisLoading}
              loading={analysisLoading}
              onClick={onAnalyzeQualifications}
              variant="gradient"
              gradient={{ from: "teal", to: "cyan", deg: 105 }}
            >
              {analysisLoading ? "Checking resume evidence..." : "Review missing qualifications"}
            </Button>
          </>
        ) : (
          <>
            <Paper withBorder radius="md" p="md" bg="dark.7">
              <Stack gap="xs">
                <Group justify="space-between" align="flex-start" wrap="wrap">
                  <div>
                    <Text fw={700}>
                      Before I write it, I have {qualificationAnalysis.question_count} important questions
                    </Text>
                    <Text size="xs" c="dimmed">Target: {qualificationAnalysis.target_role}</Text>
                  </div>
                  <Button size="compact-xs" variant="subtle" onClick={resetQualificationReview}>
                    Run review again
                  </Button>
                </Group>
                <Text size="sm" c="dimmed">{qualificationAnalysis.intro}</Text>
                {qualificationAnalysis.already_supported.length ? (
                  <Group gap={6} wrap="wrap">
                    <Text size="xs" c="dimmed">Already supported:</Text>
                    {qualificationAnalysis.already_supported.slice(0, 8).map((item) => (
                      <Badge key={item} size="sm" variant="light" color="teal">{item}</Badge>
                    ))}
                  </Group>
                ) : null}
              </Stack>
            </Paper>

            {qualificationAnalysis.questions.length ? (
              <Stack gap="sm">
                {qualificationAnalysis.questions.map((question, index) => {
                  const answer = qualificationAnswers[question.id] ?? { choice: "", details: "", skills: "" };
                  return (
                    <Paper key={question.id} withBorder radius="md" p="md" bg="dark.8">
                      <Stack gap="sm">
                        <Stack gap={4}>
                          <Group gap="xs" wrap="wrap">
                            <Badge variant="light" color="cyan">{index + 1}</Badge>
                            <Text fw={700}>{question.title}</Text>
                            <Badge size="xs" variant="outline" color="gray">{question.category}</Badge>
                          </Group>
                          <Text size="sm">{question.prompt}</Text>
                          <Text size="xs" c="dimmed">{question.why_it_matters}</Text>
                        </Stack>
                        <SegmentedControl
                          fullWidth
                          value={answer.choice}
                          onChange={(value) =>
                            setQualificationAnswers((current) => ({
                              ...current,
                              [question.id]: {
                                ...answer,
                                choice: value as QualificationAnswerState["choice"],
                              },
                            }))
                          }
                          data={[
                            { label: "Yes, I have these skills/experience", value: "yes" },
                            { label: "No", value: "no" },
                          ]}
                          color={answer.choice === "no" ? "gray" : "teal"}
                        />
                        {answer.choice === "yes" ? (
                          <Stack gap="xs">
                            <Group justify="space-between" align="center" wrap="wrap">
                              <Text size="sm" fw={600}>Confirmed experience</Text>
                              <Button
                                size="compact-xs"
                                variant="subtle"
                                color="cyan"
                                leftSection={<IconCopy size={14} />}
                                onClick={() => copySection(question.example_answer, `${question.title} fictional example`)}
                              >
                                Copy experience example
                              </Button>
                            </Group>
                            <Textarea
                              label="Supporting details (optional)"
                              description={`The placeholder below is fictional and is never submitted. Replace it only with facts you can defend. AI will draft conservative wording when this field is blank. ${question.detail_prompt}`}
                              placeholder={question.example_answer}
                              value={answer.details}
                              onChange={(event) =>
                                setQualificationAnswers((current) => ({
                                  ...current,
                                  [question.id]: { ...answer, choice: "yes", details: event.currentTarget.value },
                                }))
                              }
                              error={
                                answer.details.trim().toUpperCase().startsWith("FICTIONAL EXAMPLE")
                                  ? "Replace the fictional example with your real facts, or clear the field to let AI use the Yes confirmation."
                                  : undefined
                              }
                              autosize
                              minRows={4}
                              maxRows={10}
                            />
                            <Group justify="space-between" align="center" wrap="wrap">
                              <Text size="sm" fw={600}>Confirmed skills</Text>
                              <Button
                                size="compact-xs"
                                variant="subtle"
                                color="cyan"
                                leftSection={<IconCopy size={14} />}
                                onClick={() => copySection(question.example_skills, `${question.title} skills example`)}
                              >
                                Copy skills example
                              </Button>
                            </Group>
                            <Textarea
                              label="Relevant skills (optional)"
                              description={`Add every genuine tool, platform, method, and domain skill connected to this qualification. ${question.skills_prompt}`}
                              placeholder={question.example_skills}
                              value={answer.skills}
                              onChange={(event) =>
                                setQualificationAnswers((current) => ({
                                  ...current,
                                  [question.id]: { ...answer, choice: "yes", skills: event.currentTarget.value },
                                }))
                              }
                              error={
                                answer.skills.trim().toUpperCase().startsWith("FICTIONAL SKILLS EXAMPLE")
                                  ? "Remove the fictional label and keep only skills you genuinely possess, or clear the field."
                                  : undefined
                              }
                              autosize
                              minRows={2}
                              maxRows={8}
                            />
                          </Stack>
                        ) : null}
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>
            ) : (
              <Alert color="teal" variant="light" icon={<IconCheck size={18} />}>
                No critical missing qualification questions were detected. You can generate the resume now.
              </Alert>
            )}

            <Accordion variant="contained" radius="md">
              <Accordion.Item value="other-confirmed">
                <Accordion.Control>Other truthful qualifications not covered above (optional)</Accordion.Control>
                <Accordion.Panel>
                  <Stack gap="sm">
                    <Stack gap={4}>
                      <Group justify="space-between" align="center" wrap="wrap">
                        <Text size="sm" fw={600}>Additional skills</Text>
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="cyan"
                          leftSection={<IconCopy size={14} />}
                          onClick={() => copySection(missingSkillsExample, "additional skills example")}
                        >
                          Copy skills placeholder
                        </Button>
                      </Group>
                      <Textarea
                        description="Add genuine technologies, platforms, methods, and domain skills omitted from the original resume. The AI-written placeholder reflects missing job requirements; keep only truthful items."
                        placeholder={missingSkillsExample}
                        value={confirmedSkills}
                        onChange={(e) => setConfirmedSkills(e.currentTarget.value)}
                        error={
                          /(?:FICTIONAL SKILLS EXAMPLE|^EXAMPLE - KEEP ONLY)/im.test(confirmedSkills.trim())
                            ? "Edit the copied sample and keep only skills you genuinely possess, or clear this field."
                            : undefined
                        }
                        autosize
                        minRows={3}
                        maxRows={10}
                      />
                    </Stack>
                    <Stack gap={4}>
                      <Group justify="space-between" align="center" wrap="wrap">
                        <Text size="sm" fw={600}>Additional experience or accomplishments</Text>
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="cyan"
                          leftSection={<IconCopy size={14} />}
                          onClick={() => copySection(missingExperienceExample, "additional experience example")}
                        >
                          Copy experience placeholder
                        </Button>
                      </Group>
                      <Textarea
                        description="Include employer, contribution, production status, tools, validation, result, and only supportable metrics. Detailed facts can support several distinct work-experience bullets."
                        placeholder={missingExperienceExample}
                        value={confirmedExperience}
                        onChange={(e) => setConfirmedExperience(e.currentTarget.value)}
                        error={
                          confirmedExperience.trim().toUpperCase().startsWith("FICTIONAL EXAMPLE")
                            ? "Replace every fictional detail with your real experience, or clear this field."
                            : undefined
                        }
                        autosize
                        minRows={4}
                        maxRows={14}
                      />
                    </Stack>
                  </Stack>
                </Accordion.Panel>
              </Accordion.Item>
            </Accordion>

            <Checkbox
              label="Bold important keywords in the Word download"
              description="Highlights JD-critical terms in Profile, Experience, and top Skills."
              checked={enableBold}
              onChange={(e) => setEnableBold(e.currentTarget.checked)}
            />
            <Button
              fullWidth
              size="md"
              leftSection={<IconSparkles size={20} />}
              disabled={!canSubmit || !qualificationReviewComplete || loading}
              loading={loading}
              onClick={onSubmit}
              variant="gradient"
              gradient={{ from: "teal", to: "cyan", deg: 105 }}
            >
              {loading ? "Tailoring..." : "Generate tailored resume with confirmed answers"}
            </Button>
            {!qualificationReviewComplete && qualificationAnalysis.questions.length ? (
              <Text size="xs" c="orange" ta="center">
                Answer every question Yes or No. Supporting details for Yes answers are optional but produce stronger bullets.
              </Text>
            ) : null}
          </>
        )}
        */}
        {jobFilterBlock ? (
          <Alert
            variant="light"
            color="orange"
            title="Blocked: not a fully remote, non-federal job"
            icon={<IconAlertCircle size={18} />}
          >
            <Stack gap="xs">
              <Text size="sm">{jobFilterBlock.message}</Text>
              <List size="sm" spacing={6}>
                {jobFilterBlock.reasons.map((reason, i) => (
                  <List.Item key={`${reason.category}-${i}`}>
                    <Text span fw={600} size="sm">
                      {reason.label}:
                    </Text>{" "}
                    <Text span size="sm" c="dimmed" fs="italic">
                      “{reason.evidence}”
                    </Text>
                  </List.Item>
                ))}
              </List>
            </Stack>
          </Alert>
        ) : null}
        {error ? (
          <Alert variant="light" color="red" title="Could not tailor resume" icon={<IconAlertCircle size={18} />}>
            {error}
          </Alert>
        ) : null}
      </Stack>
    </Paper>
  );

  // Small enough to keep whole: stays in view at the bottom of the screen like resumeActions.
  const coverLetterControls = (
    <Paper
      p={{ base: "md", sm: "lg" }}
      radius="lg"
      withBorder
      shadow="lg"
      style={{ position: "sticky", bottom: 12, zIndex: 20, background: "var(--mantine-color-dark-7)" }}
    >
      <Stack gap="sm">
        <TextInput
          label="Company name (optional)"
          description="Used in the salutation when provided (e.g. Acme Corp)."
          placeholder="Acme Corp"
          value={companyName}
          onChange={(e) => {
            setCompanyName(e.target.value);
            setCoverLetterError(null);
          }}
          size="md"
        />
        <Button
          fullWidth
          size="md"
          leftSection={<IconMail size={20} />}
          disabled={!canSubmit || coverLetterLoading}
          loading={coverLetterLoading}
          onClick={onCoverLetterSubmit}
          variant="gradient"
          gradient={{ from: "teal", to: "cyan", deg: 105 }}
        >
          {coverLetterLoading ? "Writing…" : "Generate cover letter"}
        </Button>
        {!canSubmit && !coverLetterLoading ? (
          <Text size="xs" c="dimmed" ta="center">
            {usesTeamResume
              ? "Add a job description (20+ characters)."
              : "Add a .docx or .pdf resume and a job description (20+ characters)."}
          </Text>
        ) : null}
        {coverLetterError ? (
          <Alert variant="light" color="red" title="Could not generate cover letter" icon={<IconAlertCircle size={18} />}>
            {coverLetterError}
          </Alert>
        ) : null}
      </Stack>
    </Paper>
  );

  const questionsControls = (
    <Paper p={{ base: "md", sm: "lg" }} radius="lg" withBorder shadow="sm">
      <Stack gap="sm">
        <TextInput
          label="Company name (optional)"
          description="Helps answers to “Why this company?” questions."
          placeholder="Acme Corp"
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          size="md"
        />
        <Text size="xs" c="dimmed">
          Answers use only facts from your resume, matched to the job description above. Ask follow-ups like “make it
          shorter” to refine an answer.
        </Text>
      </Stack>
    </Paper>
  );

  // Kept in view at the bottom of the screen while the job description and options are
  // filled in, so members never scroll down to find it.
  const resumeActions = (
    <Paper
      p="sm"
      radius="lg"
      withBorder
      shadow="lg"
      style={{ position: "sticky", bottom: 12, zIndex: 20, background: "var(--mantine-color-dark-7)" }}
    >
      <Stack gap="xs">
        <Button
          fullWidth
          size="md"
          leftSection={<IconSparkles size={20} />}
          disabled={!canSubmit || loading}
          loading={loading}
          onClick={onSubmit}
          variant="gradient"
          gradient={{ from: "teal", to: "cyan", deg: 105 }}
        >
          {loading ? "Generating ideal sample..." : "Generate perfect-match sample résumé"}
        </Button>
        {loading ? (
          <Button
            fullWidth
            size="md"
            color="red"
            variant="light"
            leftSection={<IconPlayerStop size={20} />}
            onClick={stopTailoring}
          >
            Stop generating
          </Button>
        ) : null}
        {!canSubmit && !loading ? (
          <Text size="xs" c="dimmed" ta="center">
            {usesTeamResume
              ? "Add a job description (20+ characters)."
              : "Add a .docx or .pdf resume and a job description (20+ characters)."}
          </Text>
        ) : null}
      </Stack>
    </Paper>
  );

  const inputColumn = (
    <Stack gap="md">
      {sharedInputsPaper}
      {activeTab === "resume"
        ? resumeControls
        : activeTab === "questions"
          ? questionsControls
          : coverLetterControls}
      {activeTab === "resume" ? resumeActions : null}
    </Stack>
  );

  const resultColumnFull =
    result && (!isNarrow || resultPanelOpen) ? (
      <Paper
        component="section"
        aria-labelledby="result-heading"
        p={{ base: "md", sm: "lg" }}
        radius="lg"
        withBorder
        shadow="sm"
        h={{ base: "auto", lg: "100%" }}
        style={{ minHeight: 0 }}
      >
        <Stack gap="md" h="100%">
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
            <Title order={2} id="result-heading" size="h4">
              Result
            </Title>
            <Group gap="xs" wrap="wrap">
              <Badge
                size="lg"
                variant="light"
                color={result.used_llm ? "teal" : "gray"}
                leftSection={result.used_llm ? <IconSparkles size={14} /> : undefined}
              >
                {result.used_llm ? "AI" : "Offline + keywords"}
              </Badge>
              <Tooltip label="Copy full assembled resume">
                <ActionIcon variant="filled" color="teal" size="lg" radius="md" onClick={copyResult} aria-label="Copy full">
                  <IconCopy size={18} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>

          {result.keywords_highlighted.length > 0 ? (
            <Stack gap={6}>
              <Text size="xs" c="dimmed">
                Bold in Word export: JD-critical tools, keywords, and metrics in experience; top-matched skills in
                Skills.
              </Text>
              <Group gap={6} wrap="wrap" aria-label="Keywords bolded in tailored resume">
                {result.keywords_highlighted.slice(0, 20).map((k) => (
                  <Badge key={k} variant="outline" color="gray" size="sm">
                    {k}
                  </Badge>
                ))}
              </Group>
            </Stack>
          ) : null}

          {docxExportPanel}

          {!result.used_llm ? (
            <Alert variant="light" color="orange" title="AI experience bullets not generated" icon={<IconAlertCircle size={18} />}>
              {result.openai_configured === false ? (
                <>
                  No AI API key is configured on the server (<code>DEEPSEEK_API_KEY</code> with{" "}
                  <code>AI_PROVIDER=deepseek</code>, or <code>OPENAI_API_KEY</code>). Add it to{" "}
                  <code>backend/.env</code> for local dev or set it in Railway for production, then restart the server.
                </>
              ) : result.llm_error ? (
                <>
                  {isOutOfCredit(result.llm_error) ? (
                    <>
                      The AI provider account is out of credit, so the AI step couldn&apos;t run. Ask the site owner to
                      top up the AI balance, then try again.
                    </>
                  ) : (
                    <>
                      The AI step failed: <Text span fw={500}>{result.llm_error}</Text> Check the backend logs, the AI
                      provider&apos;s billing, and network access.
                    </>
                  )}{" "}
                  Your original experience bullets are shown below.
                </>
              ) : (
                <>
                  AI is configured but the AI step did not run successfully. Restart the backend and try again. Until
                  then, your original experience bullets are shown below (summary/skills get keyword notes only).
                </>
              )}
            </Alert>
          ) : experienceBulletCount === 0 ? (
            <Alert variant="light" color="orange" title="No experience bullets in response" icon={<IconAlertCircle size={18} />}>
              The tailor response did not include accomplishment bullets. Try again or check backend logs. Full experience text
              is shown below if present.
            </Alert>
          ) : null}

          <Stack gap="md">
            <Paper withBorder radius="md" p="md" bg="dark.7">
              <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="xs">
                <Group gap="xs">
                  <ThemeIcon size={36} radius="md" variant="light" color="yellow">
                    <IconFileCv size={20} stroke={1.25} />
                  </ThemeIcon>
                  <Title order={3} size="h5">
                    Header / title
                  </Title>
                </Group>
                <Tooltip label="Copy header">
                  <ActionIcon
                    variant="light"
                    color="yellow"
                    size="lg"
                    radius="md"
                    onClick={() => copySection(result.tailored_contact, "Header")}
                    aria-label="Copy header"
                    disabled={!result.tailored_contact?.trim()}
                  >
                    <IconCopy size={18} />
                  </ActionIcon>
                </Tooltip>
              </Group>
              <Text size="sm" c="gray.1" style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}>
                {result.tailored_contact?.trim() || "—"}
              </Text>
            </Paper>

            <Paper withBorder radius="md" p="md" bg="dark.7">
              <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="xs">
                <Group gap="xs">
                  <ThemeIcon size={36} radius="md" variant="light" color="teal">
                    <IconUser size={20} stroke={1.25} />
                  </ThemeIcon>
                  <Title order={3} size="h5">
                    Professional summary
                  </Title>
                </Group>
                <Tooltip label="Copy profile">
                  <ActionIcon
                    variant="light"
                    color="teal"
                    size="lg"
                    radius="md"
                    onClick={() => copySection(result.tailored_summary, "Profile")}
                    aria-label="Copy profile"
                    disabled={!result.tailored_summary?.trim()}
                  >
                    <IconCopy size={18} />
                  </ActionIcon>
                </Tooltip>
              </Group>
              <Text size="sm" c="gray.1" style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}>
                {result.tailored_summary?.trim() || "—"}
              </Text>
            </Paper>

            <Paper withBorder radius="md" p="md" bg="dark.7">
              <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="xs">
                <Group gap="xs">
                  <ThemeIcon size={36} radius="md" variant="light" color="cyan">
                    <IconBriefcase size={20} stroke={1.25} />
                  </ThemeIcon>
                  <Title order={3} size="h5">
                    Experience
                  </Title>
                  {experienceBulletCount > 0 ? (
                    <Badge size="sm" variant="light" color="cyan">
                      {experienceBulletCount} bullets
                    </Badge>
                  ) : null}
                </Group>
                <Tooltip label={experienceBlocks.length > 1 ? "Copy all positions (plain text)" : "Copy experience"}>
                  <ActionIcon
                    variant="light"
                    color="cyan"
                    size="lg"
                    radius="md"
                    onClick={() => copySection(result.tailored_experience, "Experience")}
                    aria-label="Copy experience"
                    disabled={!result.tailored_experience?.trim()}
                  >
                    <IconCopy size={18} />
                  </ActionIcon>
                </Tooltip>
              </Group>
              <ScrollArea type="auto" offsetScrollbars h={{ base: "min(44dvh, 380px)", sm: "min(52dvh, 480px)" }} scrollbarSize={8}>
                <Stack gap="sm">
                  {(experienceBlocks.length ? experienceBlocks : []).map((block, i) => {
                    const meta = parseExperienceCardMeta(block);
                    const detail = meta.detailBody.trim();
                    const hasBullets = detail.length > 0;
                    const showSplitMeta =
                      !meta.headerLine.includes("|") &&
                      (meta.companyLine || meta.periodLine || meta.locationLine);
                    return (
                      <Paper
                        key={`exp-${i}`}
                        withBorder
                        p="sm"
                        radius="sm"
                        bg="dark.8"
                        style={{
                          borderLeftWidth: 4,
                          borderLeftStyle: "solid",
                          borderLeftColor: "var(--mantine-color-cyan-filled)",
                        }}
                      >
                        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mb={8}>
                          <Text size="xs" tt="uppercase" fw={600} c="cyan.4">
                            {experienceBlocks.length > 1 ? `Position ${i + 1}` : "Experience"}
                          </Text>
                          <Tooltip
                            label={
                              experienceBlocks.length > 1 ? `Copy position ${i + 1} only` : "Copy this block"
                            }
                          >
                            <ActionIcon
                              variant="subtle"
                              color="cyan"
                              size="sm"
                              radius="md"
                              aria-label={`Copy position ${i + 1}`}
                              onClick={() =>
                                copySection(block, experienceBlocks.length > 1 ? `Position ${i + 1}` : "Experience")
                              }
                            >
                              <IconCopy size={16} />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                        <Stack gap={6}>
                          <Text fw={700} size="sm" lh={1.4} c="gray.0">
                            {meta.headerLine || meta.titleLine || block.split(/\r?\n/).find((l) => l.trim()) || "—"}
                          </Text>
                          {showSplitMeta ? (
                            <Group gap="xs" wrap="wrap" align="center">
                              {meta.companyLine ? (
                                <Text fw={700} size="sm" c="gray.2">
                                  {meta.companyLine}
                                </Text>
                              ) : null}
                              {meta.periodLine ? (
                                <Badge size="sm" variant="light" color="cyan">
                                  {meta.periodLine}
                                </Badge>
                              ) : null}
                              {meta.locationLine ? (
                                <Text size="xs" c="dimmed">
                                  {meta.locationLine}
                                </Text>
                              ) : null}
                            </Group>
                          ) : null}
                          <Divider my={4} label="Details" labelPosition="center" />
                          {hasBullets ? (
                            <Stack gap={4}>
                              {detail.split(/\r?\n/).map((line, li) =>
                                line.trim() ? (
                                  <Text
                                    key={`exp-line-${i}-${li}`}
                                    fz="sm"
                                    c="gray.1"
                                    style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.65 }}
                                  >
                                    {highlightTermsInText(
                                      line,
                                      result.experience_keywords_highlighted?.length
                                        ? result.experience_keywords_highlighted
                                        : result.keywords_highlighted,
                                    )}
                                  </Text>
                                ) : null,
                              )}
                            </Stack>
                          ) : (
                            <Text size="sm" c="dimmed" fs="italic">
                              No accomplishment bullets for this role yet. Run with OPENAI_API_KEY set for JD-generated
                              bullets, or check the downloaded Word file.
                            </Text>
                          )}
                        </Stack>
                      </Paper>
                    );
                  })}
                  {!experienceBlocks.length ? (
                    <Text size="sm" c="dimmed">
                      —
                    </Text>
                  ) : null}
                  {experienceBlocks.length > 0 && experienceBulletCount === 0 && result.tailored_experience?.trim() ? (
                    <>
                      <Divider my={4} label="Full experience text" labelPosition="center" />
                      <Text
                        component="pre"
                        fz="sm"
                        ff="inherit"
                        c="gray.1"
                        style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0, lineHeight: 1.65 }}
                      >
                        {result.tailored_experience}
                      </Text>
                    </>
                  ) : null}
                </Stack>
              </ScrollArea>
            </Paper>

            <Paper withBorder radius="md" p="md" bg="dark.7">
              <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="xs">
                <Group gap="xs">
                  <ThemeIcon size={36} radius="md" variant="light" color="grape">
                    <IconWriting size={20} stroke={1.25} />
                  </ThemeIcon>
                  <Title order={3} size="h5">
                    Skills
                  </Title>
                </Group>
                <Tooltip
                  label={
                    skillsDisplay.parts.postingHint ? "Copy skills + alignment note" : "Copy skills (full text)"
                  }
                >
                  <ActionIcon
                    variant="light"
                    color="grape"
                    size="lg"
                    radius="md"
                    onClick={() => copySection(result.tailored_skills, "Skills")}
                    aria-label="Copy skills"
                    disabled={!result.tailored_skills?.trim()}
                  >
                    <IconCopy size={18} />
                  </ActionIcon>
                </Tooltip>
              </Group>
              <Stack gap="sm">
                {skillsDisplay.segments.length > 0 ? (
                  skillsDisplay.segments.map((seg, i) => (
                    <Paper
                      key={`sk-${i}`}
                      withBorder
                      p="sm"
                      radius="sm"
                      bg="dark.8"
                      style={{
                        borderLeftWidth: 4,
                        borderLeftStyle: "solid",
                        borderLeftColor: "var(--mantine-color-grape-filled)",
                      }}
                    >
                      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
                        <Text size="sm" c="gray.2" lh={1.65} style={{ flex: 1, minWidth: 0 }}>
                          <Text component="span" fw={700} c="gray.1">
                            {seg.label}:
                          </Text>{" "}
                          {highlightTermsInText(
                            seg.text,
                            result.skills_keywords_highlighted?.length
                              ? result.skills_keywords_highlighted
                              : result.keywords_highlighted,
                            { boldColor: "gray.1" },
                          )}
                        </Text>
                        <Tooltip label={`Copy ${seg.label} line`}>
                          <ActionIcon
                            variant="subtle"
                            color="grape"
                            size="sm"
                            radius="md"
                            aria-label={`Copy ${seg.label}`}
                            onClick={() =>
                              copySection(`${seg.label}: ${seg.text}`, `${seg.label} (skills)`)
                            }
                          >
                            <IconCopy size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Paper>
                  ))
                ) : skillsDisplay.parts.body.trim() ? (
                  <Text size="sm" c="gray.1" style={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}>
                    {skillsDisplay.parts.body}
                  </Text>
                ) : !skillsDisplay.parts.postingHint ? (
                  <Text size="sm" c="dimmed">
                    —
                  </Text>
                ) : null}
                {skillsDisplay.parts.postingHint ? (
                  <Paper withBorder p="sm" radius="sm" bg="dark.9" style={{ borderStyle: "dashed" }}>
                    <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mb={6}>
                      <div>
                        <Text size="xs" tt="uppercase" fw={600} c="dimmed">
                          Posting alignment hints
                        </Text>
                        <Text size="xs" c="dimmed">
                          Optional keywords to weave in only when accurate.
                        </Text>
                      </div>
                      <Tooltip label="Copy alignment hints only">
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="sm"
                          radius="md"
                          aria-label="Copy posting hints"
                          onClick={() =>
                            copySection(skillsDisplay.parts.postingHint ?? "", "Posting alignment hints")
                          }
                        >
                          <IconCopy size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                    <Text size="xs" c="dimmed" style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}>
                      {skillsDisplay.parts.postingHint}
                    </Text>
                  </Paper>
                ) : null}
              </Stack>
            </Paper>

            {result.tailored_education?.trim() ? (
              <Paper withBorder radius="md" p="md" bg="dark.7">
                <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="xs">
                  <Title order={3} size="h5">
                    Education
                  </Title>
                  <Tooltip label="Copy education">
                    <ActionIcon
                      variant="light"
                      color="indigo"
                      size="lg"
                      radius="md"
                      onClick={() => copySection(result.tailored_education, "Education")}
                      aria-label="Copy education"
                    >
                      <IconCopy size={18} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
                <Text size="sm" c="gray.1" style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}>
                  {result.tailored_education}
                </Text>
              </Paper>
            ) : null}

            {result.tailored_other?.trim() ? (
              <Paper withBorder radius="md" p="md" bg="dark.7">
                <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="xs">
                  <Title order={3} size="h5">
                    Additional
                  </Title>
                  <Tooltip label="Copy additional sections">
                    <ActionIcon
                      variant="light"
                      color="gray"
                      size="lg"
                      radius="md"
                      onClick={() => copySection(result.tailored_other, "Additional")}
                      aria-label="Copy additional"
                    >
                      <IconCopy size={18} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
                <Text size="sm" c="gray.1" style={{ whiteSpace: "pre-wrap", lineHeight: 1.65 }}>
                  {result.tailored_other}
                </Text>
              </Paper>
            ) : null}
          </Stack>

          <Accordion variant="contained" radius="md">
            <Accordion.Item value="full">
              <Accordion.Control>Full assembled resume (plain text)</Accordion.Control>
              <Accordion.Panel>
                <ScrollArea type="auto" offsetScrollbars h={resultHeight} scrollbarSize={8}>
                  <Text
                    component="pre"
                    fz="xs"
                    ff="monospace"
                    style={{
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      margin: 0,
                    }}
                  >
                    {result.tailored_resume}
                  </Text>
                </ScrollArea>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>

          {result.match_scores && Object.keys(result.match_scores).length > 0 ? (
            <>
              <Divider label="Evidence audit" labelPosition="left" />
              <Group gap="xs" wrap="wrap">
                {Object.entries(result.match_scores).map(([key, value]) => (
                  <Badge key={key} variant="light" color={value >= 75 ? "teal" : value >= 50 ? "yellow" : "orange"}>
                    {key.replaceAll("_", " ")}: {value}
                  </Badge>
                ))}
                {result.audit_report?.validation?.status ? (
                  <Badge
                    variant="light"
                    color={result.audit_report.validation.status === "PASS" ? "teal" : "red"}
                  >
                    validator: {result.audit_report.validation.status}
                  </Badge>
                ) : null}
              </Group>
              {result.gap_report?.length ? (
                <Alert color="orange" variant="light" icon={<IconAlertCircle size={18} />}>
                  <Stack gap={6}>
                    {result.gap_report.slice(0, 4).map((gap) => (
                      <Text key={gap} size="sm">
                        {gap}
                      </Text>
                    ))}
                  </Stack>
                </Alert>
              ) : null}
              {result.integration_report?.length ? (
                <Paper withBorder radius="md" p="md" bg="dark.7">
                  <Stack gap={6}>
                    <Text fw={600} size="sm">
                      Integration report
                    </Text>
                    <List size="sm" spacing={4} c="dimmed">
                      {result.integration_report.map((item) => (
                        <List.Item key={item}>{item}</List.Item>
                      ))}
                    </List>
                  </Stack>
                </Paper>
              ) : null}
            </>
          ) : null}

          {result.ats_tips.length > 0 ? (
            <>
              <Divider label="ATS tips" labelPosition="left" />
              <List
                size="sm"
                spacing="xs"
                c="dimmed"
                icon={
                  <ThemeIcon size={20} radius="xl" variant="light" color="teal">
                    <IconCheck size={12} />
                  </ThemeIcon>
                }
              >
                {result.ats_tips.map((t) => (
                  <List.Item key={t}>{t}</List.Item>
                ))}
              </List>
            </>
          ) : null}
        </Stack>
      </Paper>
    ) : null;

  const resultColumnPlaceholder = !result ? (
    <Paper
      component="section"
      p={{ base: "md", sm: "xl" }}
      radius="lg"
      withBorder
      h={{ base: "auto", lg: "100%" }}
      style={{ alignContent: "center" }}
    >
      <Stack align="center" gap="sm" py={{ base: "xl", lg: "calc(8 * var(--mantine-spacing-xl))" }}>
        <ThemeIcon size={64} radius="xl" variant="light" color="gray">
          <IconFileCv size={32} stroke={1.25} />
        </ThemeIcon>
        <Text ta="center" maw={380} c="dimmed" size="sm">
          Upload a Word (.docx) or PDF (.pdf) resume, paste a job description, and get a complete resume tailored for that role.
        </Text>
      </Stack>
    </Paper>
  ) : null;

  const resultColumn = resultColumnFull ?? resultColumnPlaceholder;

  const coverLetterResultColumnFull =
    coverLetterResult && (!isNarrow || resultPanelOpen) ? (
      <Paper
        component="section"
        aria-labelledby="cover-letter-result-heading"
        p={{ base: "md", sm: "lg" }}
        radius="lg"
        withBorder
        shadow="sm"
        h={{ base: "auto", lg: "100%" }}
        style={{ minHeight: 0 }}
      >
        <Stack gap="md" h="100%">
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
            <Title order={2} id="cover-letter-result-heading" size="h4">
              Cover letter
            </Title>
            <Group gap="xs" wrap="wrap">
              <Badge
                size="lg"
                variant="light"
                color={coverLetterResult.used_llm ? "teal" : "gray"}
                leftSection={coverLetterResult.used_llm ? <IconSparkles size={14} /> : undefined}
              >
                {coverLetterResult.used_llm ? "AI" : "Template draft"}
              </Badge>
              <Tooltip label="Copy cover letter">
                <ActionIcon
                  variant="filled"
                  color="teal"
                  size="lg"
                  radius="md"
                  onClick={copyCoverLetter}
                  aria-label="Copy cover letter"
                >
                  <IconCopy size={18} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>

          {coverLetterPdfUrl ? (
            <Paper withBorder radius="md" p="md" bg="dark.7">
              <Stack gap="sm">
                <Text fw={600} size="sm">
                  Download PDF
                </Text>
                <Button
                  component="a"
                  href={coverLetterPdfUrl}
                  download={coverLetterResult.pdf_download_filename || "cover-letter.pdf"}
                  leftSection={<IconDownload size={18} />}
                  variant="filled"
                  color="teal"
                  size="sm"
                  w="fit-content"
                >
                  Download cover letter (PDF)
                </Button>
              </Stack>
            </Paper>
          ) : null}

          <ScrollArea type="auto" offsetScrollbars h={resultHeight} scrollbarSize={8}>
            <Text
              component="pre"
              fz="sm"
              ff="inherit"
              c="gray.1"
              style={{
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                margin: 0,
                lineHeight: 1.75,
              }}
            >
              {coverLetterResult.cover_letter}
            </Text>
          </ScrollArea>
        </Stack>
      </Paper>
    ) : null;

  const coverLetterResultColumnPlaceholder = !coverLetterResult ? (
    <Paper
      component="section"
      p={{ base: "md", sm: "xl" }}
      radius="lg"
      withBorder
      h={{ base: "auto", lg: "100%" }}
      style={{ alignContent: "center" }}
    >
      <Stack align="center" gap="sm" py={{ base: "xl", lg: "calc(8 * var(--mantine-spacing-xl))" }}>
        <ThemeIcon size={64} radius="xl" variant="light" color="gray">
          <IconMail size={32} stroke={1.25} />
        </ThemeIcon>
        <Text ta="center" maw={380} c="dimmed" size="sm">
          Upload your resume and job description, then generate a tailored cover letter as a downloadable PDF.
        </Text>
      </Stack>
    </Paper>
  ) : null;

  const coverLetterResultColumn = coverLetterResultColumnFull ?? coverLetterResultColumnPlaceholder;

  return (
    <Container size="xl" py={{ base: "md", sm: "lg", md: "xl" }} px={{ base: "sm", sm: "md" }}>
      <Tabs value={activeTab} onChange={setActiveTab} variant="pills" radius="md" color="teal">
        <Tabs.List mb="md" grow>
          <Tabs.Tab value="resume" leftSection={<IconFileCv size={16} />}>
            Professional resume
          </Tabs.Tab>
          <Tabs.Tab value="cover-letter" leftSection={<IconMail size={16} />}>
            Cover letter
          </Tabs.Tab>
          {canUseQuestions ? (
            <Tabs.Tab value="questions" leftSection={<IconMessageQuestion size={16} />}>
              Application questions
            </Tabs.Tab>
          ) : null}
        </Tabs.List>

        <Tabs.Panel value="resume">
          {isNarrow && result && !resultPanelOpen ? (
            <Stack gap="md">{inputColumn}</Stack>
          ) : (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={{ base: "md", lg: "lg" }}>
              {inputColumn}
              {resultColumn}
            </SimpleGrid>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="cover-letter">
          {isNarrow && coverLetterResult && !resultPanelOpen ? (
            <Stack gap="md">{inputColumn}</Stack>
          ) : (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={{ base: "md", lg: "lg" }}>
              {inputColumn}
              {coverLetterResultColumn}
            </SimpleGrid>
          )}
        </Tabs.Panel>

        {/* keepMounted (Tabs default) keeps the chat history when switching tabs. */}
        {canUseQuestions ? (
          <Tabs.Panel value="questions">
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={{ base: "md", lg: "lg" }}>
              {inputColumn}
              <ApplicationQuestionsChat
                teamMemberResumeOf={usesTeamResume ? resumeAccess?.team_member_name || "your team member" : null}
                file={file}
                jobDescription={jobDescription}
                companyName={companyName.trim()}
                height={resultHeight}
              />
            </SimpleGrid>
          </Tabs.Panel>
        ) : null}
      </Tabs>
    </Container>
  );
}
