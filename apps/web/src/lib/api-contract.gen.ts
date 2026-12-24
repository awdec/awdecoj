// Code generated from contracts/openapi.yaml by scripts/sync-openapi-types.mjs. DO NOT EDIT.

export interface components {
  schemas: {
    StatementImage: {
      url: string;
    };
    HealthResponse: {
      status: string;
      service: string;
      version: string;
      time: string;
    };
    ReadyResponse: {
      status: "ok" | "unavailable";
      database: "up" | "down" | "unconfigured";
    };
    ApiError: {
      code: string;
      message: string;
    };
    ErrorEnvelope: {
      error: components["schemas"]["ApiError"];
    };
    UserRole: "user" | "problem_setter" | "admin";
    UserStatus: "PENDING_BOOTSTRAP" | "ACTIVE" | "DISABLED";
    PublicUser: {
      id: string;
      username: string;
      displayName: string;
      avatarId: number;
      bio: string;
      createdAt: string;
    };
    AuthUser: {
      id: string;
      username: string;
      email: string | null;
      displayName: string;
      avatarId: number;
      bio: string;
      roles: components["schemas"]["UserRole"][];
      status: components["schemas"]["UserStatus"];
      createdAt: string;
    };
    RegisterRequest: {
      username: string;
      password: string;
      inviteCode: string;
      email?: string | null;
    };
    LoginRequest: {
      username: string;
      password: string;
    };
    AuthResponse: {
      user: components["schemas"]["AuthUser"];
    };
    MeResponse: {
      user: components["schemas"]["AuthUser"];
    };
    UpdateMeRequest: {
      displayName?: string;
      email?: string | null;
      avatarId?: number;
      bio?: string;
      currentPassword?: string;
      newPassword?: string;
    };
    UserProfileResponse: {
      user: components["schemas"]["PublicUser"];
      stats: {
        totalSubmissions: number;
        acceptedSubmissions: number;
        solvedProblems: number;
        attemptedProblems: number;
        solvedByDifficulty?: {
          easy: number;
          medium: number;
          hard: number;
        };
      };
      languageStats: {
        language: components["schemas"]["Language"];
        count: number;
      }[];
      heatmap: {
        date: string;
        count: number;
      }[];
      recentSubmissions: components["schemas"]["SubmissionListItem"][];
    };
    Invitation: {
      id: string;
      code: string;
      note: string;
      maxUses: number;
      usedCount: number;
      expiresAt: string | null;
      disabledAt: string | null;
      createdBy: string;
      createdAt: string;
    };
    InvitationListResponse: {
      items: components["schemas"]["Invitation"][];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
    CreateInvitationRequest: {
      note?: string;
      maxUses: number;
      expiresAt?: string | null;
    };
    UpdateInvitationRequest: {
      note?: string;
      maxUses?: number;
      expiresAt?: string | null;
      disabled?: boolean;
    };
    AdminUser: {
      id: string;
      username: string;
      email: string | null;
      displayName: string;
      bio: string;
      roles: components["schemas"]["UserRole"][];
      status: components["schemas"]["UserStatus"];
      createdAt: string;
      updatedAt: string;
    };
    AdminUserListResponse: {
      items: components["schemas"]["AdminUser"][];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
    UpdateUserRequest: {
      status?: components["schemas"]["UserStatus"];
      roles?: components["schemas"]["UserRole"][];
    };
    Difficulty: "easy" | "medium" | "hard";
    UserProblemStatus: "SOLVED" | "ATTEMPTED" | "UNTRIED";
    DifficultyCounts: {
      easy: number;
      medium: number;
      hard: number;
    };
    SampleCase: {
      input: string;
      output: string;
    };
    ProblemSummary: {
      id: number;
      code: string;
      slug: string;
      title: string;
      difficulty: components["schemas"]["Difficulty"];
      tags: string[];
      timeLimitMs: number;
      memoryLimitMb: number;
      sampleCount: number;
      userStatus: components["schemas"]["UserProblemStatus"];
    };
    LanguageOption: {
      id: components["schemas"]["Language"];
      label: string;
    };
    ProblemDetail: {
      id: number;
      code: string;
      slug: string;
      title: string;
      difficulty: components["schemas"]["Difficulty"];
      tags: string[];
      statementMd: string;
      timeLimitMs: number;
      memoryLimitMb: number;
      supportedLanguages: components["schemas"]["LanguageOption"][];
      samples: components["schemas"]["SampleCase"][];
    };
    ProblemListResponse: {
      items: components["schemas"]["ProblemSummary"][];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
      solvedCount: number;
      tags: string[];
      appliedTags: string[];
      tagCounts: Record<string, number>;
      difficultyCounts: components["schemas"]["DifficultyCounts"];
    };
    JudgeMode: "icpc" | "ioi";
    Language: "cpp20" | "python3";
    SubmissionStatus: "PENDING" | "COMPILING" | "RUNNING" | "JUDGING" | "FINISHED" | "CANCELLED";
    Verdict: "AC" | "WA" | "TLE" | "MLE" | "RE" | "OLE" | "CE" | "SE";
    SubmissionTestResult: {
      ordinal: number;
      isSample: boolean;
      verdict: components["schemas"]["Verdict"];
      timeMs: number;
      memoryKb: number;
    };
    CreateSubmissionRequest: {
      problemId: number;
      language: components["schemas"]["Language"];
      judgeMode?: components["schemas"]["JudgeMode"];
      sourceCode: string;
    };
    CreateSubmissionResponse: {
      submissionId: string;
      status: components["schemas"]["SubmissionStatus"];
    };
    SubmissionProblem: {
      id: number;
      code: string;
      slug: string;
      title: string;
    };
    SubmissionListItem: {
      id: string;
      username: string;
      problem: components["schemas"]["SubmissionProblem"];
      language: components["schemas"]["Language"];
      status: components["schemas"]["SubmissionStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      judgeMode: components["schemas"]["JudgeMode"];
      passedCount: number | null;
      score: number | null;
      totalCount: number;
      currentCase: number;
      timeMs: number | null;
      memoryKb: number | null;
      createdAt: string;
      finishedAt: string | null;
    };
    SubmissionListResponse: {
      items: components["schemas"]["SubmissionListItem"][];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
    Submission: {
      id: string;
      username: string;
      problem: components["schemas"]["SubmissionProblem"];
      language: components["schemas"]["Language"];
      sourceCode: string;
      status: components["schemas"]["SubmissionStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      judgeMode: components["schemas"]["JudgeMode"];
      passedCount: number | null;
      score: number | null;
      totalCount: number;
      currentCase: number;
      timeMs: number | null;
      memoryKb: number | null;
      compileLog: string | null;
      judgeEnvVersion: string | null;
      testResults: components["schemas"]["SubmissionTestResult"][];
      createdAt: string;
      finishedAt: string | null;
    };
    SampleRunRequest: {
      language: components["schemas"]["Language"];
      sourceCode: string;
      customInput?: string | null;
    };
    SampleRunStatus: "PENDING" | "RUNNING" | "FINISHED";
    SampleRunCaseResult: {
      ordinal: number;
      input: string;
      expectedOutput: string | null;
      actualOutput: string;
      verdict: components["schemas"]["Verdict"];
      timeMs: number;
      memoryKb: number;
    };
    SampleRunResponse: {
      id: string;
      language: components["schemas"]["Language"];
      status: components["schemas"]["SampleRunStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      compileLog: string | null;
      cases: components["schemas"]["SampleRunCaseResult"][];
      createdAt: string;
      finishedAt: string | null;
    };
    SubmissionStatusEvent: {
      submissionId: string;
      status: components["schemas"]["SubmissionStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      passedCount: number;
      totalCount: number;
      currentCase: number;
      timeMs: number | null;
      memoryKb: number | null;
    };
    ProblemVisibility: "DRAFT" | "PUBLIC" | "CONTEST_ONLY" | "ARCHIVED";
    TestSetStatus: "VALIDATING" | "READY" | "FAILED";
    AdminProblemListItem: {
      id: number;
      code: string;
      slug: string;
      title: string;
      difficulty: components["schemas"]["Difficulty"];
      visibility: components["schemas"]["ProblemVisibility"];
      tags: string[];
      timeLimitMs: number;
      memoryLimitMb: number;
      activeVersionId: string | null;
      activeVersionNum: number;
      activeTestsetId: string | null;
      activeTestsetVersionNum: number;
      activeTestsetCaseCount: number;
      createdAt: string;
    };
    AdminProblemListResponse: {
      items: components["schemas"]["AdminProblemListItem"][];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
    AdminProblemVersion: {
      id: string;
      versionNum: number;
      statementMd: string;
      timeLimitMs: number;
      memoryLimitMb: number;
      createdBy: string;
      createdAt: string;
    };
    AdminTestCaseManifest: {
      ordinal: number;
      isSample: boolean;
      inputBytes: number;
      outputBytes: number;
      inputSha256: string;
      outputSha256: string;
    };
    JudgeActivityBucket: {
      hour: string;
      finished: number;
      accepted: number;
    };
    JudgeActivityResponse: {
      windowHours: number;
      queued: number;
      generatedAt: string;
      buckets: components["schemas"]["JudgeActivityBucket"][];
    };
    TimeZone: string;
    CheckInFortune: "凶" | "大凶" | "吉" | "大吉";
    CheckInQuote: {
      content: string;
      source: string;
    };
    CheckInRecord: {
      fortune: components["schemas"]["CheckInFortune"];
      quote: components["schemas"]["CheckInQuote"];
    };
    DailyCheckInResponse: {
      checkInDate: string;
      timeZone: components["schemas"]["TimeZone"];
      totalDays: number;
      streakDays: number;
      today: components["schemas"]["CheckInRecord"] | null;
    };
    CreateDailyCheckInRequest: {
      timeZone: components["schemas"]["TimeZone"];
    };
    CheckerType: "standard" | "float_eps";
    CheckerConfig: {
      absEps: number;
      relEps: number;
    };
    AdminTestSet: {
      id: string;
      versionNum: number;
      caseCount: number;
      totalUncompressedBytes: number;
      archiveSha256: string;
      checkerType: string;
      checkerConfig: components["schemas"]["CheckerConfig"];
      status: components["schemas"]["TestSetStatus"];
      createdBy: string;
      createdAt: string;
      manifests: components["schemas"]["AdminTestCaseManifest"][];
    };
    AdminProblemDetail: {
      id: number;
      code: string;
      slug: string;
      title: string;
      difficulty: components["schemas"]["Difficulty"];
      visibility: components["schemas"]["ProblemVisibility"];
      tags: string[];
      statementMd: string;
      timeLimitMs: number;
      memoryLimitMb: number;
      published: boolean;
      activeVersionId: string | null;
      activeTestsetId: string | null;
      createdAt: string;
      versions: components["schemas"]["AdminProblemVersion"][];
      testSets: components["schemas"]["AdminTestSet"][];
      samples: components["schemas"]["SampleCase"][];
    };
    CreateAdminProblemRequest: {
      code: string;
      slug: string;
      title: string;
      difficulty: components["schemas"]["Difficulty"];
      tags: string[];
      statementMd: string;
      timeLimitMs: number;
      memoryLimitMb: number;
    };
    UpdateAdminProblemRequest: {
      title: string;
      difficulty: components["schemas"]["Difficulty"];
      tags: string[];
      statementMd: string;
      timeLimitMs: number;
      memoryLimitMb: number;
      sampleOrdinals?: number[];
    };
    PublishProblemRequest: {
      visibility?: "PUBLIC" | "CONTEST_ONLY";
    };
    UploadInlineTestCase: {
      input: string;
      output: string;
      isSample: boolean;
    };
    UploadInlineTestSetRequest: {
      cases: components["schemas"]["UploadInlineTestCase"][];
      checkerType?: components["schemas"]["CheckerType"];
      checkerConfig?: components["schemas"]["CheckerConfig"];
    };
    ActivateTestSetRequest: {
      testsetId: string;
      sampleOrdinals?: number[];
      checkerType?: components["schemas"]["CheckerType"];
      checkerConfig?: components["schemas"]["CheckerConfig"];
    };
    VerifySolutionRequest: {
      testsetId?: string | null;
      language: components["schemas"]["Language"];
      sourceCode: string;
    };
    SolutionVerificationCase: {
      ordinal: number;
      isSample: boolean;
      verdict: components["schemas"]["Verdict"];
      timeMs: number;
      memoryKb: number;
    };
    SolutionVerificationResponse: {
      id: string;
      problemId: number;
      problemVersionId: string | null;
      testsetId: string;
      language: components["schemas"]["Language"];
      status: components["schemas"]["SampleRunStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      passedCount: number;
      totalCount: number;
      maxTimeMs: number | null;
      maxMemoryKb: number | null;
      compileLog: string | null;
      judgeEnvVersion: string | null;
      cases: components["schemas"]["SolutionVerificationCase"][];
      createdAt: string;
      finishedAt: string | null;
    };
    AdminTagItem: {
      name: string;
      problemCount: number;
      createdAt: string;
    };
    AdminTagListResponse: {
      items: components["schemas"]["AdminTagItem"][];
    };
    CreateAdminTagRequest: {
      name: string;
    };
    QueuePriority: "contest" | "realtime" | "rejudge";
    AttemptTriggerReason: "INITIAL" | "LEASE_RECOVERY" | "ADMIN_REJUDGE";
    RejudgeBatchStatus: "PENDING" | "RUNNING" | "FINISHED" | "CANCELLED";
    RejudgeSubmissionResponse: {
      submissionId: string;
      status: components["schemas"]["SubmissionStatus"];
      queuePriority: components["schemas"]["QueuePriority"];
      attemptSeq: number;
    };
    CancelSubmissionResponse: {
      id: string;
      status: components["schemas"]["SubmissionStatus"];
    };
    JudgeAttempt: {
      id: string;
      submissionId: string;
      attemptNo: number;
      triggerReason: components["schemas"]["AttemptTriggerReason"];
      rejudgeBatchId: string | null;
      testsetId: string | null;
      workerId: string;
      verdict: components["schemas"]["Verdict"] | null;
      passedCount: number;
      totalCount: number;
      timeMs: number | null;
      memoryKb: number | null;
      compileLog: string | null;
      judgeEnvVersion: string | null;
      checkerType: components["schemas"]["CheckerType"];
      checkerConfig: components["schemas"]["CheckerConfig"];
      testResults: components["schemas"]["SubmissionTestResult"][];
      startedAt: string;
      finishedAt: string | null;
    };
    JudgeAttemptListResponse: {
      submissionId: string;
      items: components["schemas"]["JudgeAttempt"][];
    };
    RejudgeBatch: {
      id: string;
      problemId: number | null;
      problemCode: string;
      problemTitle: string;
      testsetId: string | null;
      requestedBy: string;
      totalCount: number;
      completedCount: number;
      status: components["schemas"]["RejudgeBatchStatus"];
      createdAt: string;
      finishedAt: string | null;
    };
    RejudgeBatchListResponse: {
      items: components["schemas"]["RejudgeBatch"][];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
    QueueStatusCounts: {
      pending: number;
      compiling: number;
      running: number;
      judging: number;
      finished: number;
      cancelled: number;
    };
    QueuePriorityCounts: {
      contest: number;
      realtime: number;
      rejudge: number;
    };
    StreamQueueStats: {
      stream: string;
      length: number;
      pending: number;
    };
    QueueOverviewResponse: {
      outboxUnpublished: number;
      expiredLeases: number;
      redisAvailable: boolean;
      statusCounts: components["schemas"]["QueueStatusCounts"];
      priorityCounts: components["schemas"]["QueuePriorityCounts"];
      streams: components["schemas"]["StreamQueueStats"][];
      recentBatches: components["schemas"]["RejudgeBatch"][];
      sampledAt: string;
    };
  };
}
