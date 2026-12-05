using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.KnowledgeArticle.v1;
using App.Grpc.Protobuf.CRM.KnowledgeArticle.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.KnowledgeArticle.Features.CreatingKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.DeletingKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.GettingAllKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.UpdatingKnowledgeArticle.V1;

namespace CRM.GrpcServices.KnowledgeArticle.V1
{
    public class GrpcKnowledgeArticleServer : CRMKnowledgeArticles.CRMKnowledgeArticlesBase
    {
        private readonly ILogger<GrpcKnowledgeArticleServer> _logger;
        private readonly IMediator _mediator;

        public GrpcKnowledgeArticleServer(ILogger<GrpcKnowledgeArticleServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<KnowledgeArticlePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new KnowledgeArticlePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.KnowledgeArticle.Features.GettingPageKnowledgeArticle.V1.GetPageKnowledgeArticles(request));
                res.Data = new KnowledgeArticlePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcKnowledgeArticleServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<KnowledgeArticleListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
        {
            var res = new KnowledgeArticleListResDtoMessage { Status = 200, Data = new KnowledgeArticleListResDto() };
            try
            {
                var items = await _mediator.Send(new GetAllKnowledgeArticle(null, null));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcKnowledgeArticleServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors != null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);
            }
            return res;
        }

        public override async Task<KnowledgeArticleResDtoMessage> Add(CreateKnowledgeArticleRequest request, ServerCallContext context)
        {
            var res = new KnowledgeArticleResDtoMessage { Status = 200 };
            try
            {
                var command = new CreateKnowledgeArticle(
                    request.Title,
                    request.Body,
                    request.Category,
                    request.CaseId.String_To_guid_OrNull(),
                    request.IsPublished
                )
                {
                    ArticleNumber = NullIfEmpty(request.ArticleNumber),
                    UrlName = NullIfEmpty(request.UrlName),
                    Summary = NullIfEmpty(request.Summary),
                    PublicationStatus = NullIfEmpty(request.PublicationStatus),
                    ValidationStatus = NullIfEmpty(request.ValidationStatus),
                    VisibleInternal = request.VisibleInternal,
                    VisibleCustomer = request.VisibleCustomer,
                    Owner = NullIfEmpty(request.Owner),
                };
                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Add), context);
            }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                await _mediator.Send(new DeleteKnowledgeArticle(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcKnowledgeArticleServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors != null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);
            }
            return res;
        }

        public override async Task<KnowledgeArticleResDtoMessage> Update(UpdateKnowledgeArticleRequest request, ServerCallContext context)
        {
            var res = new KnowledgeArticleResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new UpdateKnowledgeArticle(
                    id, request.Title, request.Body, request.Category, NullIfEmpty(request.UrlName), NullIfEmpty(request.Summary),
                    NullIfEmpty(request.PublicationStatus), NullIfEmpty(request.ValidationStatus),
                    request.VisibleInternal, request.VisibleCustomer, NullIfEmpty(request.Owner), request.ViewCount,
                    NullIfEmpty(request.ModifiedBy)));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Update), context);
            }
            return res;
        }

        private static string? NullIfEmpty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

        private static KnowledgeArticleResponse MapToResponse(CRM.KnowledgeArticle.KnowledgeArticleResult r)
        {
            return new KnowledgeArticleResponse
            {
                Id = r.Id.ToString(),
                Title = r.Title,
                Body = r.Body,
                Category = r.Category,
                CaseId = r.CaseId?.ToString(),
                IsPublished = r.IsPublished,
                ArticleNumber = r.ArticleNumber,
                UrlName = r.UrlName,
                Summary = r.Summary,
                PublicationStatus = r.PublicationStatus,
                ValidationStatus = r.ValidationStatus,
                VisibleInternal = r.VisibleInternal,
                VisibleCustomer = r.VisibleCustomer,
                ViewCount = r.ViewCount,
                Owner = r.Owner,
                PublishedDate = r.PublishedDate?.ToProtobufTimestampForceUtc(),
                ArchivedDate = r.ArchivedDate?.ToProtobufTimestampForceUtc(),
                ArchivedBy = r.ArchivedBy,
                CreatedAt = r.CreatedAt?.ToProtobufTimestampForceUtc(),
                LastModified = r.LastModified?.ToProtobufTimestampForceUtc(),
                LastModifiedBy = r.LastModifiedBy,
            };
        }

        private void HandleException(Exception ex, KnowledgeArticleResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcKnowledgeArticleServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

            if (details != null)
            {
                res.Status = details.StatusCode;
                res.Title = details.Title;
                if (details.Errors != null)
                {
                    var errorsStr = JsonConvert.SerializeObject(details.Errors);
                    JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                    {
                        res.Errors.Add(f.Key, string.Join(", ", f.Value));
                    });
                }
                else
                    res.Errors.Add(details.Title, details.Detail);
            }
            else
                res.Errors.Add("ex", ex.Message);
        }
    }
}
