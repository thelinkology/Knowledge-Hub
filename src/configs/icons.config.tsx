/**
 * Every icon in the app, by meaning. Components import from here — never from react-icons directly —
 * so the icon language stays consistent and can be swapped in one place.
 */
import type { ReactNode } from 'react'
import type { DiagramIconKey } from '@/@types/library/DiagramComponent'
import {
    TbActivity,
    TbTimeline,
    TbAdjustmentsHorizontal,
    TbAlertTriangle,
    TbAlignLeft,
    TbApi,
    TbArrowDown,
    TbArrowLeft,
    TbArrowRight,
    TbArrowUp,
    TbArrowsMaximize,
    TbArrowsMinimize,
    TbBell,
    TbBold,
    TbBolt,
    TbBook,
    TbBooks,
    TbBox,
    TbBug,
    TbBuildingSkyscraper,
    TbBulb,
    TbCalendar,
    TbChartBar,
    TbCheck,
    TbChecklist,
    TbChevronDown,
    TbChevronLeft,
    TbChevronRight,
    TbChevronUp,
    TbChevronsLeft,
    TbChevronsRight,
    TbCircleCheck,
    TbClipboardList,
    TbClock,
    TbCloud,
    TbCode,
    TbCompass,
    TbCopy,
    TbCornerDownRight,
    TbCube,
    TbDatabase,
    TbDeviceDesktop,
    TbDeviceFloppy,
    TbDownload,
    TbExternalLink,
    TbEye,
    TbEyeOff,
    TbFileDescription,
    TbFilePlus,
    TbFileSpreadsheet,
    TbFileText,
    TbFilter,
    TbFlag,
    TbFocusCentered,
    TbFolder,
    TbDots,
    TbFolderFilled,
    TbFolders,
    TbGavel,
    TbGripVertical,
    TbH2,
    TbH3,
    TbHandClick,
    TbHierarchy,
    TbHistory,
    TbHourglass,
    TbIndentDecrease,
    TbIndentIncrease,
    TbInfoCircle,
    TbInfoSquareRounded,
    TbItalic,
    TbKey,
    TbKeyOff,
    TbLayoutDashboard,
    TbLayoutGrid,
    TbLayoutKanban,
    TbLifebuoy,
    TbLink,
    TbList,
    TbListCheck,
    TbListDetails,
    TbListNumbers,
    TbListTree,
    TbLock,
    TbLogin,
    TbLogout,
    TbMail,
    TbMessageCircle,
    TbMoon,
    TbNote,
    TbPackage,
    TbPaperclip,
    TbPencil,
    TbPhoto,
    TbPlayerPlay,
    TbStopwatch,
    TbPlugConnected,
    TbPlus,
    TbPresentation,
    TbPrinter,
    TbPuzzle,
    TbQuote,
    TbRefresh,
    TbReportAnalytics,
    TbRestore,
    TbRobot,
    TbRoute,
    TbSchool,
    TbSearch,
    TbSelector,
    TbSend,
    TbMessageChatbot,
    TbPlayerStopFilled,
    TbSeparatorHorizontal,
    TbServer2,
    TbShieldCheck,
    TbShieldLock,
    TbShieldX,
    TbSitemap,
    TbSparkles,
    TbStar,
    TbSubtask,
    TbArrowsSort,
    TbStarFilled,
    TbSun,
    TbTable,
    TbTableDown,
    TbTag,
    TbTemplate,
    TbTerminal2,
    TbTool,
    TbTopologyStar3,
    TbTransfer,
    TbTrash,
    TbUpload,
    TbUser,
    TbUserCircle,
    TbUserCog,
    TbUserPlus,
    TbUsers,
    TbUsersGroup,
    TbVideo,
    TbWorld,
    TbX,
} from 'react-icons/tb'
import type { IconType } from 'react-icons'

// ── Actions ──
export const AddIcon = TbPlus
export const EditIcon = TbPencil
export const DeleteIcon = TbTrash
export const SaveIcon = TbDeviceFloppy
export const CopyIcon = TbCopy
export const RefreshIcon = TbRefresh
export const RestoreIcon = TbRestore
export const PreviewIcon = TbEye
export const ShowPasswordIcon = TbEye
export const HidePasswordIcon = TbEyeOff
export const EmailIcon = TbMail
export const PasswordIcon = TbKey
export const KeyIcon = TbKey
export const ViewIcon = TbEye
export const LinkIcon = TbLink
export const ExternalLinkIcon = TbExternalLink
export const UploadIcon = TbUpload
export const DownloadIcon = TbDownload
export const PrintIcon = TbPrinter
export const FileIcon = TbFileText
export const SubmitIcon = TbSend
export const SendMessageIcon = TbArrowUp
export const StopIcon = TbPlayerStopFilled
export const ChatIcon = TbMessageChatbot
export const StartIcon = TbPlayerPlay
export const CloseIcon = TbX
export const CheckIcon = TbCheck
export const SearchIcon = TbSearch
export const FilterIcon = TbFilter
export const DragIcon = TbGripVertical
export const MoveUpIcon = TbArrowUp
export const MoveDownIcon = TbArrowDown
export const NextIcon = TbChevronRight
export const PrevIcon = TbChevronLeft
export const ExpandIcon = TbChevronDown
export const CollapseIcon = TbChevronUp
export const ForwardIcon = TbArrowRight
export const SignInIcon = TbLogin
export const SignOutIcon = TbLogout
export const AddUserIcon = TbUserPlus
export const GenerateIcon = TbSparkles
export const FavoriteIcon = TbStar
export const FavoriteFilledIcon = TbStarFilled
export const TagIcon = TbTag
export const HistoryIcon = TbHistory
export const SpreadsheetIcon = TbFileSpreadsheet

// ── Table of contents (sub-articles) ──
export const IndentIcon = TbIndentIncrease
export const OutdentIcon = TbIndentDecrease
export const HideTocIcon = TbChevronsLeft
export const ShowTocIcon = TbChevronsRight
export const TocIcon = TbListTree
export const SubArticleIcon = TbCornerDownRight
export const AddSubArticleIcon = TbFilePlus

// ── Status ──
export const SuccessIcon = TbCircleCheck
export const ApproveIcon = TbCircleCheck
export const WarningIcon = TbAlertTriangle
export const InfoIcon = TbInfoCircle
export const LockedIcon = TbLock
export const TwoFactorIcon = TbShieldCheck
export const ResetTwoFactorIcon = TbShieldX
export const ClockIcon = TbClock
export const TimerIcon = TbStopwatch
export const CalendarIcon = TbCalendar
/** The task board's views */
export const GanttIcon = TbTimeline
export const BoardIcon = TbLayoutKanban
export const SubtasksIcon = TbSubtask
export const DurationIcon = TbHourglass
export const NotificationIcon = TbBell
export const DarkModeIcon = TbMoon
export const LightModeIcon = TbSun
export const GotchaIcon = TbAlertTriangle
export const BestPracticeIcon = TbBulb

// ── People & admin ──
export const StudentsIcon = TbUsers
export const PeopleIcon = TbUsers
export const RolesIcon = TbUserCog
export const SettingsIcon = TbAdjustmentsHorizontal
export const AuditIcon = TbShieldLock

// ── Task board, issue log, calendar, activity ──
export const CommentIcon = TbMessageCircle
export const IssueIcon = TbBug
export const PriorityIcon = TbFlag
export const AttachmentIcon = TbPaperclip
export const AssigneeIcon = TbUserCircle
export const StatusIcon = TbCircleCheck
export const ActivityIcon = TbActivity
export const MentionIcon = TbUser
export const ChooseIcon = TbSelector

// ── File browser (client builds & files, library folders) ──
export const FolderIcon = TbFolderFilled
/** A menu of more actions (…) */
export const MoreIcon = TbDots
export const GridViewIcon = TbLayoutGrid
export const ListViewIcon = TbListDetails
export const SortIcon = TbArrowsSort

// ── Editor toolbar ──
export const HeadingIcon = TbH2
export const SubheadingIcon = TbH3
export const BoldIcon = TbBold
export const ItalicIcon = TbItalic
export const LinkInsertIcon = TbLink
export const BulletListIcon = TbList
export const NumberedListIcon = TbListNumbers
export const QuoteIcon = TbQuote
export const CalloutIcon = TbInfoSquareRounded
export const CodeIcon = TbCode
export const TableIcon = TbTable
export const DividerIcon = TbSeparatorHorizontal
export const ImageIcon = TbPhoto
/** Lines of text: the glyph on a document file's icon */
export const TextLinesIcon = TbAlignLeft
export const VideoIcon = TbVideo
export const FullScreenIcon = TbArrowsMaximize
export const ExitFullScreenIcon = TbArrowsMinimize

// ── Agent integration ──
export const RevokeKeyIcon = TbKeyOff
export const AgentIcon = TbRobot
export const TerminalIcon = TbTerminal2

const navigationIcon = {
    dashboard: <TbLayoutDashboard />,
    knowledge: <TbBooks />,
    collection: <TbFolders />,
    article: <TbFileText />,
    library: <TbPackage />,
    clients: <TbBuildingSkyscraper />,
    chat: <TbMessageChatbot />,
    intake: <TbClipboardList />,
    brd: <TbFileDescription />,
    users: <TbUserCog />,
    products: <TbPackage />,
    rules: <TbRoute />,
    integrations: <TbPlugConnected />,
    api: <TbApi />,
    agent: <TbRobot />,
    folder: <TbFolders />,
    decisions: <TbGavel />,
    tasks: <TbLayoutKanban />,
    issues: <TbBug />,
    calendar: <TbCalendar />,
    activity: <TbActivity />,
    workload: <TbUsersGroup />,
    time: <TbStopwatch />,
    audit: <TbShieldLock />,
    recent: <TbCompass />,
    help: <TbLifebuoy />,
    route: <TbRoute />,
    checklist: <TbChecklist />,
    // Article kinds (ArticleKindOptions.articleKindIcon)
    concept: <TbBulb />,
    howTo: <TbListCheck />,
    tutorial: <TbSchool />,
    reference: <TbBook />,
    troubleshooting: <TbTool />,
    bestPractice: <TbCircleCheck />,
    // Asset kinds (Asset.assetKindIcon)
    script: <TbCode />,
    architecture: <TbSitemap />,
    demo: <TbPresentation />,
    component: <TbPuzzle />,
    template: <TbTemplate />,
} satisfies Record<string, ReactNode>

export type NavigationIconKey = keyof typeof navigationIcon

export default navigationIcon as Record<NavigationIconKey, ReactNode>

// ── Architecture diagrams (library/Diagram: component kinds and the designer) ──
export const DiagramIcon = TbTopologyStar3
export const NoteIcon = TbNote
export const MoveLeftIcon = TbArrowLeft
export const MoveRightIcon = TbArrowRight
export const FitViewIcon = TbFocusCentered

const diagramIcons = {
    source: TbServer2,
    database: TbDatabase,
    cube: TbCube,
    dimension: TbHierarchy,
    procedure: TbBolt,
    fact: TbTableDown,
    report: TbReportAnalytics,
    person: TbUser,
    action: TbHandClick,
    pipeline: TbTransfer,
    service: TbCloud,
    file: TbFileSpreadsheet,
    api: TbApi,
    app: TbDeviceDesktop,
    chart: TbChartBar,
    code: TbCode,
    folder: TbFolder,
    table: TbTable,
    document: TbFileText,
    users: TbUsers,
    email: TbMail,
    security: TbLock,
    bot: TbRobot,
    web: TbWorld,
    package: TbBox,
    schedule: TbCalendar,
    alert: TbBell,
} satisfies Record<DiagramIconKey, IconType>

export type { DiagramIconKey }

/** Icon components for diagram component types (DiagramComponent.icon) */
export const diagramIcon: Record<DiagramIconKey, IconType> = diagramIcons
