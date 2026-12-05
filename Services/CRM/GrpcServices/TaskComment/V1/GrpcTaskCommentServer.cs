using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.TaskComment.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using App.Grpc.Protobuf.CRM.TaskComment.v1;
    using App.Grpc.Protobuf.CRM.TaskComment.v1.DTO;
    using CRM.TaskComment.Features;
    using CRM.TaskComment.Features.CreatingTaskComment.V1;
    using CRM.TaskComment.Features.DeletingTaskComment.V1;
    using CRM.TaskComment.Features.GettingAllTaskComment.V1;

    /// <summary>A task's comment thread: list it, add to it, and delete your own comment.</summary>
    public class GrpcTaskCommentServer : CRMTaskComments.CRMTaskCommentsBase
    {
        private readonly ILogger<GrpcTaskCommentServer> _logger;
        private readonly IMediator _mediator;

        public GrpcTaskCommentServer(ILogger<GrpcTaskCommentServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static TaskCommentResponse ToResponse(TaskCommentResult x) => new()
        {
            Id = x.Id.ToString(),
            TaskId = x.TaskId.ToString(),
            Comment = x.Comment,
            CreatedBy = x.CreatedBy,
            CreatedAt = x.CreatedAt.ToProtobufTimestampForceUtc(),
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcTaskCommentServer), action, ex, context, errors, setStatus, setTitle);

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<TaskCommentPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new TaskCommentPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.TaskComment.Features.GettingPageTaskComment.V1.GetPageTaskComments(request));
                res.Data = new TaskCommentPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(ToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcTaskCommentServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<TaskCommentListResDtoMessage> GetAll(GetTaskCommentsRequest r, ServerCallContext context)
        {
            var res = new TaskCommentListResDtoMessage { Status = 200, Data = new() };
            try
            {
                var items = await _mediator.Send(new GetAllTaskComment(GrpcErrors.ParseId(r.TaskId)));
                res.Data.Items.AddRange(items.Select(ToResponse));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<TaskCommentResDtoMessage> Add(CreateTaskCommentRequest r, ServerCallContext context)
        {
            var res = new TaskCommentResDtoMessage { Status = 200 };
            try
            {
                res.Data = ToResponse(await _mediator.Send(new CreateTaskComment(GrpcErrors.ParseId(r.TaskId), r.Comment ?? "")));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try { await _mediator.Send(new DeleteTaskComment(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
