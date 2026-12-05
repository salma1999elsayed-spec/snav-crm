using BuildingBlocks.Exceptions;

namespace CRM.Sector.Exceptions
{
    public class SectorAlreadyExistsException : ServiceDomainException
    {
        public SectorAlreadyExistsException() : base("Sector Already Exists!")
        {
        }

        public SectorAlreadyExistsException(string message) : base(message)
        {
        }

        public SectorAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
