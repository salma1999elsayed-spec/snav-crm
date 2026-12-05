using BuildingBlocks.Core.Model;


namespace CRM.Models
{

    public record TaskComment : Aggregate<Guid>
	{

        public Guid? TaskId { get; set; }

        public string? Comment { get; set; }

        public byte[]? AttachedFile { get; set; }

        public string? AttachedFileName { get; set; }


        public virtual Task? Task { get; set; }
    }

}
