using BuildingBlocks.Web;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.ListView.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using App.Grpc.Protobuf.CRM.ListView.v1;
    using App.Grpc.Protobuf.CRM.ListView.v1.DTO;
    using CRM.ListView;
    using CRM.ListView.Features.CreatingListView.V1;
    using CRM.ListView.Features.DeletingListView.V1;
    using CRM.ListView.Features.GettingAllListView.V1;
    using CRM.ListView.Features.UpdatingListView.V1;

    /// <summary>
    /// Saved list views. GetAll returns the caller's own views of a record type and those shared
    /// with all users; only the owner may update or delete one.
    /// </summary>
    public class GrpcListViewServer : CRMListViews.CRMListViewsBase
    {
        private readonly ILogger<GrpcListViewServer> _logger;
        private readonly IMediator _mediator;
        private readonly ICurrentTenantAndUserProvider _userProvider;

        public GrpcListViewServer(ILogger<GrpcListViewServer> logger, IMediator mediator, ICurrentTenantAndUserProvider userProvider)
        {
            _logger = logger;
            _mediator = mediator;
            _userProvider = userProvider;
        }

        private ListViewResponse ToResponse(ListViewResult x) => new()
        {
            Id = x.Id.ToString(),
            Name = x.Name,
            EntityType = x.EntityType,
            Visibility = x.Visibility,
            OwnerId = x.OwnerId,
            FiltersJson = x.FiltersJson,
            IsMine = string.Equals(x.OwnerId, _userProvider.GetCurrentUserId(), StringComparison.OrdinalIgnoreCase),
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcListViewServer), action, ex, context, errors, setStatus, setTitle);

        public override async Task<ListViewResDtoMessage> Add(CreateListViewRequest r, ServerCallContext context)
        {
            var res = new ListViewResDtoMessage { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new CreateListView(r.Name, r.EntityType, r.Visibility, r.FiltersJson))); }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ListViewResDtoMessage> Update(UpdateListViewRequest r, ServerCallContext context)
        {
            var res = new ListViewResDtoMessage { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new UpdateListView(GrpcErrors.ParseId(r.Id), r.Name, r.Visibility, r.FiltersJson))); }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try { await _mediator.Send(new DeleteListView(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ListViewListResDtoMessage> GetAll(GetListViewsRequest r, ServerCallContext context)
        {
            var res = new ListViewListResDtoMessage { Status = 200, Data = new() };
            try
            {
                var items = await _mediator.Send(new GetAllListView(r.EntityType));
                items.OrderBy(x => x.Name).ToList().ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
