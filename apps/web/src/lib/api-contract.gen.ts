// Code generated from contracts/openapi.yaml by scripts/sync-openapi-types.mjs. DO NOT EDIT.

export interface components {
  schemas: {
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
      bio: string;
      createdAt: string;
    };
    AuthUser: {
      id: string;
      username: string;
      email: string | null;
      displayName: string;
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
      tags: string[];
      difficultyCounts: components["schemas"]["DifficultyCounts"];
    };
    Language: "cpp20" | "python3";
    SubmissionStatus: "PENDING" | "COMPILING" | "RUNNING" | "JUDGING" | "FINISHED";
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
      problem: components["schemas"]["SubmissionProblem"];
      language: components["schemas"]["Language"];
      status: components["schemas"]["SubmissionStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      passedCount: number;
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
      problem: components["schemas"]["SubmissionProblem"];
      language: components["schemas"]["Language"];
      sourceCode: string;
      status: components["schemas"]["SubmissionStatus"];
      verdict: components["schemas"]["Verdict"] | null;
      passedCount: number;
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
  };
}
