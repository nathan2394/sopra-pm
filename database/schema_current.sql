-- =====================================================================
-- SOPRA PM — live database schema (generated from the server catalog)
-- Database: SOPRA_PM on sopra-db.sopra.services
-- This reflects the database AS IT RUNS, which has drifted from the
-- numbered migration files. Treat this file as the source of truth.
-- =====================================================================

-- TeamMembers  (16 rows)
CREATE TABLE dbo.[TeamMembers] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [Name                  ] NVARCHAR(120)    NOT NULL,
    [Role                  ] NVARCHAR(60)     NOT NULL,
    [Email                 ] NVARCHAR(200)    NULL,
    [Areas                 ] NVARCHAR(500)    NULL,
    [Rules                 ] NVARCHAR(MAX)    NULL,
    [CapacitySp            ] INT              NOT NULL DEFAULT ((20)),
    [AvatarColor           ] NVARCHAR(20)     NULL,
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    [PasswordHash          ] NVARCHAR(255)    NULL,
    [TelegramId            ] BIGINT           NULL,
    [IsActive              ] BIT              NULL DEFAULT ((1)),
    CONSTRAINT [PK_TeamMembers] PRIMARY KEY CLUSTERED ([Id])
);
CREATE INDEX [IX_TeamMembers_Role] ON dbo.[TeamMembers] (Role);
CREATE UNIQUE INDEX [UQ_TeamMembers_Email] ON dbo.[TeamMembers] (Email) WHERE ([Email] IS NOT NULL);

-- Projects  (16 rows)
CREATE TABLE dbo.[Projects] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [Name                  ] NVARCHAR(120)    NOT NULL,
    [Code                  ] NVARCHAR(10)     NULL,
    [Description           ] NVARCHAR(MAX)    NULL,
    [System                ] NVARCHAR(40)     NULL,
    [OwnerId               ] INT              NULL,
    [Color                 ] NVARCHAR(20)     NOT NULL DEFAULT ('#0033CC'),
    [Status                ] NVARCHAR(20)     NOT NULL DEFAULT ('Active'),
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    [PresenterIds          ] VARCHAR(255)     NULL,
    CONSTRAINT [PK_Projects] PRIMARY KEY CLUSTERED ([Id]),
    CONSTRAINT [FK_Projects_Owner] FOREIGN KEY ([OwnerId]) REFERENCES dbo.[TeamMembers]([Id]) ON DELETE SET NULL
);
CREATE INDEX [IX_Projects_Code] ON dbo.[Projects] (Code);

-- Sprints  (22 rows)
CREATE TABLE dbo.[Sprints] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [SprintNumber          ] INT              NOT NULL,
    [Name                  ] NVARCHAR(80)     NOT NULL,
    [Quarter               ] NVARCHAR(20)     NOT NULL,
    [StartDate             ] DATE             NOT NULL,
    [EndDate               ] DATE             NOT NULL,
    [Goal                  ] NVARCHAR(500)    NULL,
    [Status                ] NVARCHAR(20)     NOT NULL DEFAULT ('Planned'),
    [CapacitySp            ] INT              NOT NULL DEFAULT ((30)),
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    CONSTRAINT [PK_Sprints] PRIMARY KEY CLUSTERED ([Id])
);
CREATE INDEX [IX_Sprints_Quarter] ON dbo.[Sprints] (Quarter);
CREATE UNIQUE INDEX [UQ_Sprints_SprintNumber] ON dbo.[Sprints] (SprintNumber);

-- BacklogItems  (87 rows)
CREATE TABLE dbo.[BacklogItems] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [WbRef                 ] NVARCHAR(20)     NOT NULL,
    [Title                 ] NVARCHAR(200)    NOT NULL,
    [System                ] NVARCHAR(40)     NOT NULL,
    [Priority              ] NVARCHAR(140)    NOT NULL,
    [Quarter               ] NVARCHAR(200)    NOT NULL,
    [ProjectId             ] INT              NULL,
    [Phase                 ] NVARCHAR(400)    NULL,
    [SprintId              ] INT              NULL,
    [DevAssigneeId         ] INT              NULL,
    [QaAssigneeId          ] INT              NULL,
    [StoryPoints           ] INT              NULL DEFAULT ((0)),
    [TargetDate            ] DATE             NULL,
    [ActualDate            ] DATE             NULL,
    [PercentDone           ] INT              NULL DEFAULT ((0)),
    [Status                ] NVARCHAR(200)    NOT NULL DEFAULT ('Backlog'),
    [Notes                 ] NVARCHAR(MAX)    NULL,
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    [UpdatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    [UiuxAssigneeId        ] INT              NULL,
    [DataEngAssigneeId     ] INT              NULL,
    [Url                   ] NVARCHAR(500)    NULL,
    CONSTRAINT [PK_BacklogItems] PRIMARY KEY CLUSTERED ([Id])
);
CREATE INDEX [IX_BacklogItems_DataEngAssign] ON dbo.[BacklogItems] (DataEngAssigneeId);
CREATE INDEX [IX_BacklogItems_DevAssign] ON dbo.[BacklogItems] (DevAssigneeId);
CREATE INDEX [IX_BacklogItems_Priority] ON dbo.[BacklogItems] (Priority);
CREATE INDEX [IX_BacklogItems_Project] ON dbo.[BacklogItems] (ProjectId);
CREATE INDEX [IX_BacklogItems_Quarter] ON dbo.[BacklogItems] (Quarter);
CREATE INDEX [IX_BacklogItems_Sprint] ON dbo.[BacklogItems] (SprintId);
CREATE INDEX [IX_BacklogItems_Status] ON dbo.[BacklogItems] (Status);
CREATE INDEX [IX_BacklogItems_System] ON dbo.[BacklogItems] (System);
CREATE INDEX [IX_BacklogItems_UiuxAssign] ON dbo.[BacklogItems] (UiuxAssigneeId);
CREATE UNIQUE INDEX [UQ_BacklogItems_WbRef] ON dbo.[BacklogItems] (WbRef);
-- trigger: TR_BacklogItems_UpdatedAt

-- Tasks  (117 rows)
CREATE TABLE dbo.[Tasks] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [Title                 ] NVARCHAR(MAX)    NOT NULL,
    [BacklogItemId         ] INT              NOT NULL,
    [AssigneeId            ] INT              NOT NULL,
    [Status                ] VARCHAR(50)      NULL DEFAULT ('In Progress'),
    [CreatedAt             ] DATETIME         NULL DEFAULT (getdate()),
    [UpdatedAt             ] DATETIME         NULL DEFAULT (getdate()),
    [Blocker               ] NVARCHAR(MAX)    NULL,
    CONSTRAINT [PK_Tasks] PRIMARY KEY CLUSTERED ([Id]),
    CONSTRAINT [FK_Tasks_Assignee] FOREIGN KEY ([AssigneeId]) REFERENCES dbo.[TeamMembers]([Id]),
    CONSTRAINT [FK_Tasks_Backlog] FOREIGN KEY ([BacklogItemId]) REFERENCES dbo.[BacklogItems]([Id])
);
CREATE INDEX [IX_Tasks_BacklogItem] ON dbo.[Tasks] (BacklogItemId, Id);

-- BacklogAttachments  (9 rows)
CREATE TABLE dbo.[BacklogAttachments] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [ItemId                ] INT              NOT NULL,
    [Name                  ] NVARCHAR(260)    NOT NULL,
    [ContentType           ] NVARCHAR(100)    NOT NULL,
    [Size                  ] INT              NOT NULL,
    [Data                  ] VARBINARY(MAX)   NOT NULL,
    [CreatedBy             ] INT              NULL,
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    CONSTRAINT [PK_BacklogAttachments] PRIMARY KEY CLUSTERED ([Id]),
    CONSTRAINT [FK_BacklogAttachments_Actor] FOREIGN KEY ([CreatedBy]) REFERENCES dbo.[TeamMembers]([Id]) ON DELETE SET NULL,
    CONSTRAINT [FK_BacklogAttachments_Item] FOREIGN KEY ([ItemId]) REFERENCES dbo.[BacklogItems]([Id]) ON DELETE CASCADE
);
CREATE INDEX [IX_BacklogAttachments_Item] ON dbo.[BacklogAttachments] (ItemId, CreatedAt);

-- Activity  (272 rows)
CREATE TABLE dbo.[Activity] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [ItemId                ] INT              NOT NULL,
    [Kind                  ] NVARCHAR(10)     NOT NULL,
    [ActorId               ] INT              NULL,
    [Text                  ] NVARCHAR(MAX)    NULL,
    [Field                 ] NVARCHAR(40)     NULL,
    [FromValue             ] NVARCHAR(400)    NULL,
    [ToValue               ] NVARCHAR(400)    NULL,
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    CONSTRAINT [PK_Activity] PRIMARY KEY CLUSTERED ([Id]),
    CONSTRAINT [FK_Activity_Actor] FOREIGN KEY ([ActorId]) REFERENCES dbo.[TeamMembers]([Id]) ON DELETE SET NULL
);
CREATE INDEX [IX_Activity_Item_CreatedAt] ON dbo.[Activity] (ItemId, CreatedAt);
CREATE INDEX [IX_Activity_Kind] ON dbo.[Activity] (Kind);

-- PendingSupports  (4 rows)
CREATE TABLE dbo.[PendingSupports] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [SourceTaskId          ] INT              NOT NULL,
    [RequesterId           ] INT              NOT NULL,
    [TargetMemberId        ] INT              NOT NULL,
    [Message               ] NVARCHAR(MAX)    NOT NULL,
    [Status                ] VARCHAR(50)      NULL DEFAULT ('WAITING'),
    [CreatedAt             ] DATETIME         NULL DEFAULT (getdate()),
    [ResolvedAt            ] DATETIME         NULL,
    CONSTRAINT [PK_PendingSupports] PRIMARY KEY CLUSTERED ([Id]),
    CONSTRAINT [FK_PendingSupports_Requester] FOREIGN KEY ([RequesterId]) REFERENCES dbo.[TeamMembers]([Id]),
    CONSTRAINT [FK_PendingSupports_Target] FOREIGN KEY ([TargetMemberId]) REFERENCES dbo.[TeamMembers]([Id]),
    CONSTRAINT [FK_PendingSupports_Tasks] FOREIGN KEY ([SourceTaskId]) REFERENCES dbo.[Tasks]([Id])
);

-- UserSessions  (0 rows)
CREATE TABLE dbo.[UserSessions] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [SessionToken          ] NVARCHAR(255)    NOT NULL,
    [MemberId              ] INT              NOT NULL,
    [Email                 ] NVARCHAR(200)    NOT NULL,
    [Name                  ] NVARCHAR(200)    NULL,
    [Picture               ] NVARCHAR(500)    NULL,
    [ExpiresAt             ] DATETIME2(3)     NOT NULL,
    [CreatedAt             ] DATETIME2(3)     NOT NULL DEFAULT (sysutcdatetime()),
    CONSTRAINT [PK_UserSessions] PRIMARY KEY CLUSTERED ([Id]),
    CONSTRAINT [FK_UserSessions_Member] FOREIGN KEY ([MemberId]) REFERENCES dbo.[TeamMembers]([Id]) ON DELETE CASCADE
);
CREATE INDEX [IX_UserSessions_Email] ON dbo.[UserSessions] (Email);
CREATE INDEX [IX_UserSessions_ExpiresAt] ON dbo.[UserSessions] (ExpiresAt);
CREATE UNIQUE INDEX [UQ_UserSessions_Token] ON dbo.[UserSessions] (SessionToken);

-- BacklogItemsBU  (42 rows)
CREATE TABLE dbo.[BacklogItemsBU] (
    [Id                    ] INT              IDENTITY(1,1) NOT NULL,
    [WbRef                 ] NVARCHAR(20)     NOT NULL,
    [Title                 ] NVARCHAR(200)    NOT NULL,
    [System                ] NVARCHAR(40)     NOT NULL,
    [Priority              ] NVARCHAR(4)      NOT NULL,
    [Quarter               ] NVARCHAR(20)     NOT NULL,
    [ProjectId             ] INT              NULL,
    [Phase                 ] NVARCHAR(40)     NULL,
    [SprintId              ] INT              NULL,
    [DevAssigneeId         ] INT              NULL,
    [QaAssigneeId          ] INT              NULL,
    [StoryPoints           ] INT              NOT NULL,
    [TargetDate            ] DATE             NULL,
    [ActualDate            ] DATE             NULL,
    [PercentDone           ] INT              NOT NULL,
    [Status                ] NVARCHAR(20)     NOT NULL,
    [Notes                 ] NVARCHAR(MAX)    NULL,
    [CreatedAt             ] DATETIME2(3)     NOT NULL,
    [UpdatedAt             ] DATETIME2(3)     NOT NULL,
    [UiuxAssigneeId        ] INT              NULL,
    [DataEngAssigneeId     ] INT              NULL
);

