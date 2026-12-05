using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.CaseArticle.v1;
using App.Grpc.Protobuf.CRM.CaseArticle.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.CaseArticle.Features.CreatingCaseArticle.V1;
using CRM.CaseArticle.Features.DeletingCaseArticle.V1;
using CRM.CaseArticle.Features.GettingAllCaseArticle.V1;

namespace CRM.GrpcServices.CaseArticle.V1
{
    public class GrpcCaseArticleServer : CRMCaseArticles.CRMCaseArticlesBase
    {
        private readonly ILogger<GrpcCaseArticleServer> _logger;
        private readonly IMediator _mediator;

        public GrpcCaseArticleServer(ILogger<GrpcCaseArticleServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<CaseArticleResDtoMessage> Add(CreateCaseArticleRequest request, ServerCallContext context)
        {
            var res = new CaseArticleResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.CaseId, out var caseId))
                    throw new ValidationException("CaseId is invalid format");
                if (!Guid.TryParse(request.KnowledgeArticleId, out var articleId))
                    throw new ValidationException("KnowledgeArticleId is invalid format");

                var command = new CreateCaseArticle(caseId, articleId);
                var result = await _mediator.Send(command);
                res.Data = new CaseArticleResponse
                {
                    Id = result.Id.ToString(),
                    CaseId = result.CaseId.ToString(),
                    KnowledgeArticleId = result.KnowledgeArticleId.ToString(),
                    ArticleTitle = result.KnowledgeArticle?.Title,
                    ArticleCategory = result.KnowledgeArticle?.Category
                };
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

                await _mediator.Send(new DeleteCaseArticle(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseArticleServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<CaseArticlePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new CaseArticlePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.CaseArticle.Features.GettingPageCaseArticle.V1.GetPageCaseArticles(request));
                res.Data = new CaseArticlePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(new CaseArticleResponse
                {
                    Id = item.Id.ToString(),
                    CaseId = item.CaseId.ToString(),
                    KnowledgeArticleId = item.KnowledgeArticleId.ToString(),
                    ArticleTitle = item.KnowledgeArticle?.Title,
                    ArticleCategory = item.KnowledgeArticle?.Category
                }));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcCaseArticleServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<CaseArticleListResDtoMessage> GetAll(GetCaseArticlesRequest request, ServerCallContext context)
        {
            var res = new CaseArticleListResDtoMessage { Status = 200, Data = new CaseArticleListResDto() };
            try
            {
                if (!Guid.TryParse(request.CaseId, out var caseId))
                    throw new ValidationException("CaseId is invalid format");

                var items = await _mediator.Send(new GetAllCaseArticle(caseId));
                items.ForEach(result => res.Data.Items.Add(new CaseArticleResponse
                {
                    Id = result.Id.ToString(),
                    CaseId = result.CaseId.ToString(),
                    KnowledgeArticleId = result.KnowledgeArticleId.ToString(),
                    ArticleTitle = result.KnowledgeArticle?.Title,
                    ArticleCategory = result.KnowledgeArticle?.Category
                }));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseArticleServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private void HandleException(Exception ex, CaseArticleResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseArticleServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
