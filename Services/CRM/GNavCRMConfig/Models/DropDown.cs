using BuildingBlocks.Core.Model; 
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.CRMConfig.Models
{
    public record DropDown: Aggregate<Guid>
    {

        [Required]
        [MaxLength(30)]
        public string Text { get; set; }
        [Required]
        [MaxLength(255)]
        public string Type { get; set; }
        public bool IsEnabled { get; set; }= true;

        public DropDown(string text, string type)
        {
            this.Type= type;
            this.Text= text;
        }
    }
}
